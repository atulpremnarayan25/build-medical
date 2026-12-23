import { db } from '../db/index.js';
import {
	returnsTable,
	returnItemsTable,
	batchStockEventsTable,
	batchesTable,
	productsTable,
	salesTable,
	saleItemsTable,
	purchasesTable,
	purchaseItemsTable
} from '../db/schema.js';
import { eq, and, gte, sql } from 'drizzle-orm';
import type { CreateReturnInput } from '$lib/types/return.js';
import { logSyncOutbox } from '../db/sync/outbox.js';
import { logAudit } from '../audit.js';

export class ReturnError extends Error {
	code: string;
	status: number;
	constructor(code: string, message: string, status = 400) {
		super(message);
		this.name = 'ReturnError';
		this.code = code;
		this.status = status;
	}
}

export async function processReturn(input: CreateReturnInput, storeId: string, userId: string) {
	if (!Array.isArray(input.items) || input.items.length === 0) {
		throw new ReturnError('EMPTY_RETURN', 'Return must contain at least one item', 400);
	}
	if (input.returnType !== 'sales_return' && input.returnType !== 'purchase_return') {
		throw new ReturnError('INVALID_RETURN_TYPE', 'Invalid return type', 400);
	}
	if (!input.reason || !String(input.reason).trim()) {
		throw new ReturnError('REASON_REQUIRED', 'Return reason is required', 400);
	}

	if (input.returnType === 'sales_return' && !input.originalSaleId) {
		throw new ReturnError(
			'ORIGINAL_SALE_REQUIRED',
			'Original sale invoice is required for a sales return',
			400
		);
	}

	return db.transaction(async (tx) => {
		let resolvedStoreId = storeId;

		// 1. Verify related sale/purchase (ownership + non-cancelled)
		const originalQtyByBatch = new Map<string, number>();
		let effectivePurchaseId =
			input.returnType === 'purchase_return' ? input.originalPurchaseId || null : null;

		if (input.returnType === 'purchase_return' && !effectivePurchaseId) {
			// If caller omitted originalPurchaseId (e.g. expiry return from batch report),
			// inspect the batches: if they belong to a recorded GRN purchase, enforce that purchase's limits.
			const batchIds = [...new Set(input.items.map((i) => i.batchId).filter(Boolean))];
			if (batchIds.length > 0) {
				const linkedPurchaseIds = new Set<string>();
				for (const bid of batchIds) {
					const [bRow] = await tx
						.select({ purchaseId: batchesTable.purchaseId })
						.from(batchesTable)
						.where(eq(batchesTable.id, bid))
						.limit(1);
					if (bRow?.purchaseId) {
						linkedPurchaseIds.add(bRow.purchaseId);
					}
				}
				if (linkedPurchaseIds.size > 1) {
					throw new ReturnError(
						'MULTIPLE_PURCHASES',
						'Purchase return items span multiple purchase bills; return one purchase bill at a time',
						400
					);
				}
				if (linkedPurchaseIds.size === 1) {
					effectivePurchaseId = [...linkedPurchaseIds][0];
				}
			}
		}

		let hasOriginalInvoice = false;

		if (input.returnType === 'sales_return' && input.originalSaleId) {
			hasOriginalInvoice = true;
			const [sale] = await tx
				.select()
				.from(salesTable)
				.where(eq(salesTable.id, input.originalSaleId))
				.limit(1);
			if (!sale) throw new ReturnError('NOT_FOUND', 'Original sale not found', 404);
			if (storeId && sale.storeId && sale.storeId !== storeId) {
				throw new ReturnError('FORBIDDEN', 'Forbidden: Cross-tenant return denied', 403);
			}
			if (sale.status === 'cancelled') {
				throw new ReturnError('CANCELLED_SALE', 'Cannot process return for a cancelled sale', 409);
			}
			resolvedStoreId = resolvedStoreId || sale.storeId;

			const origItems = await tx
				.select({ batchId: saleItemsTable.batchId, quantity: saleItemsTable.quantity })
				.from(saleItemsTable)
				.where(eq(saleItemsTable.saleId, input.originalSaleId));
			for (const oi of origItems) {
				originalQtyByBatch.set(
					oi.batchId,
					(originalQtyByBatch.get(oi.batchId) || 0) + Number(oi.quantity || 0)
				);
			}

			const prevReturned = await tx
				.select({ batchId: returnItemsTable.batchId, quantity: returnItemsTable.quantity })
				.from(returnItemsTable)
				.innerJoin(returnsTable, eq(returnItemsTable.returnId, returnsTable.id))
				.where(
					and(
						eq(returnsTable.originalSaleId, input.originalSaleId),
						eq(returnsTable.returnType, 'sales_return')
					)
				);
			for (const pr of prevReturned) {
				if (originalQtyByBatch.has(pr.batchId)) {
					originalQtyByBatch.set(
						pr.batchId,
						originalQtyByBatch.get(pr.batchId)! - Number(pr.quantity || 0)
					);
				}
			}
		} else if (input.returnType === 'purchase_return' && effectivePurchaseId) {
			hasOriginalInvoice = true;
			const [purchase] = await tx
				.select()
				.from(purchasesTable)
				.where(eq(purchasesTable.id, effectivePurchaseId))
				.limit(1);
			if (!purchase) throw new ReturnError('NOT_FOUND', 'Original purchase not found', 404);
			if (storeId && purchase.storeId && purchase.storeId !== storeId) {
				throw new ReturnError('FORBIDDEN', 'Forbidden: Cross-tenant return denied', 403);
			}
			if (purchase.status === 'cancelled') {
				throw new ReturnError(
					'CANCELLED_PURCHASE',
					'Cannot process return for a cancelled purchase',
					409
				);
			}
			resolvedStoreId = resolvedStoreId || purchase.storeId;

			const origItems = await tx
				.select({ batchId: purchaseItemsTable.batchId, quantity: purchaseItemsTable.quantity })
				.from(purchaseItemsTable)
				.where(eq(purchaseItemsTable.purchaseId, effectivePurchaseId));
			for (const oi of origItems) {
				originalQtyByBatch.set(
					oi.batchId,
					(originalQtyByBatch.get(oi.batchId) || 0) + Number(oi.quantity || 0)
				);
			}

			const prevReturned = await tx
				.select({ batchId: returnItemsTable.batchId, quantity: returnItemsTable.quantity })
				.from(returnItemsTable)
				.innerJoin(returnsTable, eq(returnItemsTable.returnId, returnsTable.id))
				.where(
					and(
						eq(returnsTable.originalPurchaseId, effectivePurchaseId),
						eq(returnsTable.returnType, 'purchase_return')
					)
				);
			for (const pr of prevReturned) {
				if (originalQtyByBatch.has(pr.batchId)) {
					originalQtyByBatch.set(
						pr.batchId,
						originalQtyByBatch.get(pr.batchId)! - Number(pr.quantity || 0)
					);
				}
			}
		}

		// Validate all line items up front before inserting the return header
		const validatedItems: { batchId: string; quantity: number; lineAmount: number }[] = [];
		const batchReqTotals = new Map<string, number>();

		for (const item of input.items) {
			const qty = Number(item.quantity);
			const lineAmount = Number(item.lineAmount);
			if (!item.batchId || !Number.isFinite(qty) || qty <= 0) {
				throw new ReturnError(
					'INVALID_QUANTITY',
					'Return quantity must be a positive finite number',
					400
				);
			}
			if (!Number.isFinite(lineAmount) || lineAmount < 0) {
				throw new ReturnError(
					'INVALID_AMOUNT',
					'Return line amount must be a non-negative finite number',
					400
				);
			}
			batchReqTotals.set(item.batchId, (batchReqTotals.get(item.batchId) || 0) + qty);
			validatedItems.push({ batchId: item.batchId, quantity: qty, lineAmount });
		}

		if (hasOriginalInvoice) {
			for (const [batchId, reqQty] of batchReqTotals.entries()) {
				const maxAllowed = originalQtyByBatch.get(batchId);
				if (maxAllowed === undefined) {
					throw new ReturnError(
						'BATCH_MISMATCH',
						`Batch ${batchId} does not belong to the referenced original invoice`,
						400
					);
				}
				if (reqQty > maxAllowed) {
					throw new ReturnError(
						'OVER_RETURN',
						`Return quantity (${reqQty}) exceeds remaining returnable quantity (${Math.max(0, maxAllowed)}) for batch ${batchId}`,
						409
					);
				}
			}
		}

		// 2. Insert Return
		const [newReturn] = await tx
			.insert(returnsTable)
			.values({
				returnType: input.returnType,
				originalSaleId: input.returnType === 'sales_return' ? input.originalSaleId : null,
				originalPurchaseId: input.returnType === 'purchase_return' ? effectivePurchaseId : null,
				reason: String(input.reason).trim(),
				createdBy: userId
			})
			.returning();

		await logSyncOutbox(tx, 'returns', newReturn.id, 'insert', newReturn, resolvedStoreId);

		// 3. Process each item with locked batch ownership check and atomic stock update
		for (const item of validatedItems) {
			const delta = input.returnType === 'sales_return' ? item.quantity : -item.quantity;

			const [batch] = await tx
				.select({
					id: batchesTable.id,
					batchNo: batchesTable.batchNo,
					quantityRemaining: batchesTable.quantityRemaining,
					storeId: productsTable.storeId
				})
				.from(batchesTable)
				.innerJoin(productsTable, eq(batchesTable.productId, productsTable.id))
				.where(eq(batchesTable.id, item.batchId))
				.for('update', { of: batchesTable });

			if (!batch) {
				throw new ReturnError('NOT_FOUND', `Batch ID ${item.batchId} not found`, 404);
			}
			if (resolvedStoreId && batch.storeId && batch.storeId !== resolvedStoreId) {
				throw new ReturnError('FORBIDDEN', 'Forbidden: Cross-tenant batch return denied', 403);
			}

			if (
				input.returnType === 'purchase_return' &&
				Number(batch.quantityRemaining || 0) < item.quantity
			) {
				throw new ReturnError(
					'INSUFFICIENT_STOCK',
					`Insufficient stock in batch ${batch.batchNo} for purchase return (Available: ${batch.quantityRemaining}, Returning: ${item.quantity})`,
					409
				);
			}

			const [retItem] = await tx
				.insert(returnItemsTable)
				.values({
					returnId: newReturn.id,
					batchId: item.batchId,
					quantity: String(item.quantity),
					lineAmount: String(item.lineAmount)
				})
				.returning();

			await logSyncOutbox(tx, 'return_items', retItem.id, 'insert', retItem, batch.storeId);

			const updateWhere =
				delta < 0
					? and(
							eq(batchesTable.id, item.batchId),
							gte(batchesTable.quantityRemaining, String(item.quantity))
						)
					: eq(batchesTable.id, item.batchId);

			const [updatedBatch] = await tx
				.update(batchesTable)
				.set({
					quantityRemaining: sql`${batchesTable.quantityRemaining} + ${delta}`,
					syncVersion: sql`${batchesTable.syncVersion} + 1`,
					updatedAt: new Date()
				})
				.where(updateWhere)
				.returning();

			if (!updatedBatch) {
				throw new ReturnError(
					'INSUFFICIENT_STOCK',
					`Stock changed concurrently for batch ${batch.batchNo}`,
					409
				);
			}

			await logSyncOutbox(tx, 'batches', updatedBatch.id, 'update', updatedBatch, batch.storeId);

			const [stockEvent] = await tx
				.insert(batchStockEventsTable)
				.values({
					batchId: item.batchId,
					delta: String(delta),
					eventType: input.returnType,
					referenceId: newReturn.id,
					reason: String(input.reason).trim(),
					createdBy: userId
				})
				.returning();

			await logSyncOutbox(
				tx,
				'batch_stock_events',
				stockEvent.id,
				'insert',
				stockEvent,
				batch.storeId
			);
		}

		await logAudit(tx, {
			storeId: resolvedStoreId,
			entityType: 'return',
			entityId: newReturn.id,
			action: 'create',
			performedBy: userId,
			afterValue: {
				returnType: input.returnType,
				originalSaleId: input.originalSaleId || null,
				originalPurchaseId: input.originalPurchaseId || null,
				reason: String(input.reason).trim(),
				itemCount: validatedItems.length
			}
		});

		return newReturn;
	});
}
