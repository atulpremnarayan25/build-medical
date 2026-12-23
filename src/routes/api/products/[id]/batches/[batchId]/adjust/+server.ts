import { inventoryService, productService } from '$lib/server/servicesLocator';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils';
import { db } from '$lib/server/db/index';
import { batchesTable, batchStockEventsTable } from '$lib/server/db/schema';
import { logSyncOutbox } from '$lib/server/db/sync/outbox';
import { logAudit } from '$lib/server/audit';
import { and, eq, gte, sql } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import type { RequestEvent } from './$types';

export async function POST({ params, request, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		if (locals.user.role !== 'owner_admin') {
			return errorResponse('FORBIDDEN', 'Only owner_admin can adjust batch stock', 403);
		}

		const { id, batchId } = params;
		const body = await request.json();
		const { delta, reason } = body;

		if (typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0) {
			return errorResponse('BAD_REQUEST', 'Delta must be a non-zero finite number', 400);
		}

		const storeId = locals.user.storeId || undefined;
		const product = await productService.getProduct(id, storeId);
		if (!product) {
			return errorResponse('NOT_FOUND', 'Product not found', 404);
		}

		if (
			locals.user.storeId &&
			(product as any).storeId &&
			(product as any).storeId !== locals.user.storeId
		) {
			return errorResponse('FORBIDDEN', 'Cross-tenant access denied', 403);
		}

		const batch = await inventoryService.getBatch(batchId, storeId);
		if (!batch || batch.productId !== id) {
			return errorResponse('NOT_FOUND', 'Batch not found for this product', 404);
		}

		const combinedReason = String(reason || 'Manual batch stock adjustment').trim();
		const userId = locals.user.id;
		const resolvedStoreId = (product as any).storeId || locals.user.storeId;

		const updatedBatch = await db.transaction(async (tx) => {
			const [locked] = await tx
				.select()
				.from(batchesTable)
				.where(
					and(
						eq(batchesTable.id, batchId),
						eq(batchesTable.productId, id),
						eq(batchesTable.isDeleted, false)
					)
				)
				.for('update');

			if (!locked) {
				return { error: 'NOT_FOUND' as const };
			}

			const currentQty = Number(locked.quantityRemaining);
			if (currentQty + delta < 0) {
				return { error: 'NEGATIVE_STOCK' as const, currentQty };
			}

			const whereClause =
				delta < 0
					? and(
							eq(batchesTable.id, batchId),
							gte(batchesTable.quantityRemaining, String(Math.abs(delta)))
						)
					: eq(batchesTable.id, batchId);

			const [upd] = await tx
				.update(batchesTable)
				.set({
					quantityRemaining: sql`${batchesTable.quantityRemaining} + ${delta}`,
					syncVersion: sql`${batchesTable.syncVersion} + 1`,
					updatedAt: new Date()
				})
				.where(whereClause)
				.returning();

			if (!upd) {
				return { error: 'CONFLICT' as const, currentQty };
			}

			await logSyncOutbox(tx, 'batches', upd.id, 'update', upd, resolvedStoreId);

			const eventId = uuidv4();
			const eventValues = {
				id: eventId,
				batchId,
				delta: String(delta),
				eventType: 'adjustment',
				reason: combinedReason,
				createdBy: userId,
				createdAt: new Date()
			};

			await tx.insert(batchStockEventsTable).values(eventValues as any);
			await logSyncOutbox(
				tx,
				'batch_stock_events',
				eventId,
				'insert',
				eventValues,
				resolvedStoreId
			);

			await logAudit(tx, {
				storeId: resolvedStoreId,
				entityType: 'batch',
				entityId: batchId,
				action: 'adjust',
				performedBy: userId,
				beforeValue: { batchNo: locked.batchNo, quantityRemaining: currentQty },
				afterValue: {
					quantityRemaining: Number(upd.quantityRemaining),
					delta,
					reason: combinedReason
				}
			});

			return {
				...batch,
				quantity: Number(upd.quantityRemaining)
			};
		});

		if ('error' in updatedBatch) {
			if (updatedBatch.error === 'NOT_FOUND') {
				return errorResponse('NOT_FOUND', 'Batch not found for this product', 404);
			}
			if (updatedBatch.error === 'NEGATIVE_STOCK') {
				return errorResponse(
					'BAD_REQUEST',
					`Adjustment would result in negative stock (Current: ${updatedBatch.currentQty}, Delta: ${delta})`,
					400
				);
			}
			return errorResponse('CONFLICT', 'Stock changed concurrently; please retry', 409);
		}

		return jsonResponse(updatedBatch);
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}
