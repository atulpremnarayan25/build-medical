import { json } from '@sveltejs/kit';
import { errorResponse, jsonResponse } from '$lib/server/apiUtils.js';
import { db } from '$lib/server/db/index.js';
import {
	batchStockEventsTable,
	batchesTable,
	productsTable,
	usersTable
} from '$lib/server/db/schema.js';
import { logSyncOutbox } from '$lib/server/db/sync/outbox.js';
import { logAudit } from '$lib/server/audit.js';
import { desc, eq, and, gte, sql } from 'drizzle-orm';
import type { RequestEvent } from './$types';

class AdjustmentValidationError extends Error {
	status: number;
	constructor(message: string, status = 400) {
		super(message);
		this.status = status;
	}
}

export async function GET(event: RequestEvent) {
	if (!event.locals.user) {
		return errorResponse('UNAUTHORIZED', 'Login required', 401);
	}

	try {
		const storeId = event.locals.user.storeId;
		const whereConditions = [eq(batchStockEventsTable.eventType, 'adjustment')];
		if (storeId) {
			whereConditions.push(eq(productsTable.storeId, storeId));
		}

		const adjustments = await db
			.select({
				id: batchStockEventsTable.id,
				batchId: batchStockEventsTable.batchId,
				delta: batchStockEventsTable.delta,
				eventType: batchStockEventsTable.eventType,
				reason: batchStockEventsTable.reason,
				createdAt: batchStockEventsTable.createdAt,
				batchNo: batchesTable.batchNo,
				expiryDate: batchesTable.expiryDate,
				mrp: batchesTable.mrp,
				currentRemaining: batchesTable.quantityRemaining,
				productId: batchesTable.productId,
				productName: productsTable.name,
				productCode: productsTable.barcode,
				userName: usersTable.name
			})
			.from(batchStockEventsTable)
			.leftJoin(batchesTable, eq(batchStockEventsTable.batchId, batchesTable.id))
			.leftJoin(productsTable, eq(batchesTable.productId, productsTable.id))
			.leftJoin(usersTable, eq(batchStockEventsTable.createdBy, usersTable.id))
			.where(and(...whereConditions))
			.orderBy(desc(batchStockEventsTable.createdAt))
			.limit(100);

		return json(
			adjustments.map((a) => ({
				...a,
				delta: Number(a.delta),
				mrp: Number(a.mrp || 0),
				currentRemaining: Number(a.currentRemaining || 0)
			}))
		);
	} catch (err: any) {
		console.error('Failed to fetch stock adjustments:', err);
		return errorResponse('INTERNAL_ERROR', err.message || 'Failed to fetch adjustments', 500);
	}
}

export async function POST(event: RequestEvent) {
	if (!event.locals.user) {
		return errorResponse('UNAUTHORIZED', 'Login required', 401);
	}

	if (event.locals.user.role !== 'owner_admin') {
		return errorResponse('FORBIDDEN', 'Only owner_admin can perform inventory adjustments', 403);
	}

	let body: any;
	try {
		body = await event.request.json();
	} catch {
		return errorResponse('BAD_REQUEST', 'Invalid JSON body', 400);
	}

	const { items } = body;
	if (!Array.isArray(items) || items.length === 0) {
		return errorResponse('BAD_REQUEST', 'Adjustment items array is required', 400);
	}

	try {
		const userId = event.locals.user.id;
		const storeId = event.locals.user.storeId;

		const result = await db.transaction(async (tx) => {
			const recordedEvents = [];

			for (const item of items) {
				const { batchId, delta, reasonCode, notes, reason } = item;
				const numDelta = Number(delta);

				if (!batchId || !Number.isFinite(numDelta) || numDelta === 0) {
					throw new AdjustmentValidationError(
						'Valid batchId and non-zero finite numeric delta required for each item'
					);
				}

				const combinedReason = (
					reason || [reasonCode, notes?.trim()].filter(Boolean).join(' — ')
				).trim();

				if (!combinedReason) {
					throw new AdjustmentValidationError(
						`Mandatory reason is required for adjusting batch ${batchId}`
					);
				}

				const batchConditions = [eq(batchesTable.id, batchId), eq(batchesTable.isDeleted, false)];
				if (storeId) {
					batchConditions.push(eq(productsTable.storeId, storeId));
				}
				const [existingBatch] = await tx
					.select({
						id: batchesTable.id,
						batchNo: batchesTable.batchNo,
						quantityRemaining: batchesTable.quantityRemaining,
						storeId: productsTable.storeId
					})
					.from(batchesTable)
					.innerJoin(productsTable, eq(batchesTable.productId, productsTable.id))
					.where(and(...batchConditions))
					.for('update', { of: batchesTable });

				if (!existingBatch) {
					throw new AdjustmentValidationError(`Batch ID ${batchId} not found`, 404);
				}

				const currentQty = Number(existingBatch.quantityRemaining);
				if (currentQty + numDelta < 0) {
					throw new AdjustmentValidationError(
						`Adjustment would result in negative stock for batch ${existingBatch.batchNo} (Current: ${currentQty}, Delta: ${numDelta})`,
						400
					);
				}

				const updateWhere =
					numDelta < 0
						? and(
								eq(batchesTable.id, batchId),
								gte(batchesTable.quantityRemaining, String(Math.abs(numDelta)))
							)
						: eq(batchesTable.id, batchId);

				// 1. Update batch quantity remaining atomically
				const [updatedBatch] = await tx
					.update(batchesTable)
					.set({
						quantityRemaining: sql`${batchesTable.quantityRemaining} + ${numDelta}`,
						syncVersion: sql`${batchesTable.syncVersion} + 1`,
						updatedAt: new Date()
					})
					.where(updateWhere)
					.returning();

				if (!updatedBatch) {
					throw new AdjustmentValidationError(
						`Insufficient stock for batch ${existingBatch.batchNo}`,
						409
					);
				}

				await logSyncOutbox(
					tx,
					'batches',
					updatedBatch.id,
					'update',
					updatedBatch,
					existingBatch.storeId
				);

				// 2. Insert append-only stock event
				const [stockEvent] = await tx
					.insert(batchStockEventsTable)
					.values({
						batchId,
						delta: String(numDelta),
						eventType: 'adjustment',
						reason: combinedReason,
						createdBy: userId
					})
					.returning();

				await logSyncOutbox(
					tx,
					'batch_stock_events',
					stockEvent.id,
					'insert',
					stockEvent,
					existingBatch.storeId
				);

				await logAudit(tx, {
					storeId: existingBatch.storeId,
					entityType: 'batch',
					entityId: batchId,
					action: 'adjust',
					performedBy: userId,
					beforeValue: { batchNo: existingBatch.batchNo, quantityRemaining: currentQty },
					afterValue: {
						quantityRemaining: Number(updatedBatch.quantityRemaining),
						delta: numDelta,
						reason: combinedReason
					}
				});

				recordedEvents.push(stockEvent);
			}

			return { count: recordedEvents.length, events: recordedEvents };
		});

		return jsonResponse(result, 201);
	} catch (err: any) {
		if (err instanceof AdjustmentValidationError) {
			return errorResponse('VALIDATION_ERROR', err.message, err.status);
		}
		console.error('Failed to post stock adjustment:', err);
		return errorResponse(
			'INTERNAL_ERROR',
			err.message || 'Failed to process stock adjustment',
			500
		);
	}
}
