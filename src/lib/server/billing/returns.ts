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
	purchaseItemsTable,
	suppliersTable
} from '../db/schema.js';
import { asc, eq, and, gte, inArray, ne, sql } from 'drizzle-orm';
import type { CreateReturnInput } from '$lib/types/return.js';
import { logSyncOutbox } from '../db/sync/outbox.js';
import { logAudit } from '../audit.js';
import { fromPaise, toPaise } from './money.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

	if (input.originalSaleId && !UUID_RE.test(input.originalSaleId)) {
		throw new ReturnError('INVALID_SALE_ID', 'Invalid original sale invoice ID format', 400);
	}
	if (input.originalPurchaseId && !UUID_RE.test(input.originalPurchaseId)) {
		throw new ReturnError('INVALID_PURCHASE_ID', 'Invalid original purchase bill ID format', 400);
	}

	// Validate all line items and UUIDs up front before touching the database
	const validatedItems: { batchId: string; quantity: number; lineAmount: number }[] = [];
	const batchReqTotals = new Map<string, number>();
	let totalReturnPaise = 0;

	for (const item of input.items) {
		const qty = Number(item.quantity);
		const lineAmount = Number(item.lineAmount);
		if (typeof item.batchId !== 'string' || !UUID_RE.test(item.batchId)) {
			throw new ReturnError(
				'INVALID_BATCH_ID',
				'Each return item must specify a valid batch UUID',
				400
			);
		}
		if (!Number.isFinite(qty) || qty <= 0) {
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
		totalReturnPaise += toPaise(lineAmount);
		validatedItems.push({ batchId: item.batchId, quantity: qty, lineAmount });
	}

	// Deterministic ascending batchId order prevents AB/BA row-lock deadlocks
	const distinctSortedBatchIds = [...batchReqTotals.keys()].sort();

	return db.transaction(async (tx) => {
		let resolvedStoreId = storeId;
		let effectivePurchaseId =
			input.returnType === 'purchase_return' ? input.originalPurchaseId || null : null;
		let effectiveSupplierId: string | null = null;

		// 1. Lock all involved batches in one sorted query & enforce tenant isolation FIRST
		const lockedBatches = await tx
			.select({
				id: batchesTable.id,
				batchNo: batchesTable.batchNo,
				quantityRemaining: batchesTable.quantityRemaining,
				supplierId: batchesTable.supplierId,
				purchaseId: batchesTable.purchaseId,
				storeId: productsTable.storeId
			})
			.from(batchesTable)
			.innerJoin(productsTable, eq(batchesTable.productId, productsTable.id))
			.where(inArray(batchesTable.id, distinctSortedBatchIds))
			.orderBy(asc(batchesTable.id))
			.for('update', { of: batchesTable });

		const batchById = new Map(lockedBatches.map((b) => [b.id, b]));
		for (const bid of distinctSortedBatchIds) {
			const batch = batchById.get(bid);
			if (!batch) {
				throw new ReturnError('NOT_FOUND', `Batch ID ${bid} not found`, 404);
			}
			if (resolvedStoreId && batch.storeId && batch.storeId !== resolvedStoreId) {
				throw new ReturnError('FORBIDDEN', 'Forbidden: Cross-tenant batch return denied', 403);
			}
			resolvedStoreId = resolvedStoreId || batch.storeId;
		}

		// 2. Verify related sale/purchase ownership, cancellation state, and returnable quantities
		const originalQtyByBatch = new Map<string, number>();
		let enforceInvoiceBatchMap = false;

		if (input.returnType === 'sales_return' && input.originalSaleId) {
			enforceInvoiceBatchMap = true;
			const [sale] = await tx
				.select()
				.from(salesTable)
				.where(eq(salesTable.id, input.originalSaleId))
				.limit(1);
			if (!sale) throw new ReturnError('NOT_FOUND', 'Original sale not found', 404);
			if (resolvedStoreId && sale.storeId && sale.storeId !== resolvedStoreId) {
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
		} else if (input.returnType === 'purchase_return') {
			if (effectivePurchaseId) {
				enforceInvoiceBatchMap = true;
				const [purchase] = await tx
					.select()
					.from(purchasesTable)
					.where(eq(purchasesTable.id, effectivePurchaseId))
					.limit(1);
				if (!purchase) throw new ReturnError('NOT_FOUND', 'Original purchase not found', 404);
				if (resolvedStoreId && purchase.storeId && purchase.storeId !== resolvedStoreId) {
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
				effectiveSupplierId = purchase.supplierId;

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
			} else {
				// Batch-level purchase return (e.g. near-expiry return from /reports/expiry):
				// Query ALL confirmed (non-cancelled) purchase_items across these batches rather than
				// trusting stale `batches.purchase_id` (which can point to an earlier cancelled GRN or P1 of P1+P2).
				const confirmedGrnRows = await tx
					.select({
						batchId: purchaseItemsTable.batchId,
						quantity: purchaseItemsTable.quantity,
						purchaseId: purchasesTable.id,
						supplierId: purchasesTable.supplierId
					})
					.from(purchaseItemsTable)
					.innerJoin(purchasesTable, eq(purchaseItemsTable.purchaseId, purchasesTable.id))
					.where(
						and(
							inArray(purchaseItemsTable.batchId, distinctSortedBatchIds),
							eq(purchasesTable.storeId, resolvedStoreId),
							ne(purchasesTable.status, 'cancelled'),
							eq(purchasesTable.isDeleted, false)
						)
					);

				const distinctPurchases = new Set(confirmedGrnRows.map((r) => r.purchaseId));
				const batchesWithConfirmedGrn = new Set(confirmedGrnRows.map((r) => r.batchId));
				const supplierIds = new Set<string>();

				for (const r of confirmedGrnRows) {
					if (r.supplierId) supplierIds.add(r.supplierId);
				}
				for (const bid of distinctSortedBatchIds) {
					const b = batchById.get(bid)!;
					if (b.supplierId) supplierIds.add(b.supplierId);
				}

				if (supplierIds.size > 1) {
					throw new ReturnError(
						'MULTIPLE_SUPPLIERS',
						'Purchase return items span multiple suppliers; issue one supplier debit note per supplier',
						400
					);
				}
				if (supplierIds.size === 1) {
					effectiveSupplierId = [...supplierIds][0];
				}

				// If every returned batch belongs to the exact same single confirmed GRN purchase,
				// auto-link that purchase and enforce its net returnable quantity ceiling.
				if (
					distinctPurchases.size === 1 &&
					batchesWithConfirmedGrn.size === distinctSortedBatchIds.length
				) {
					effectivePurchaseId = [...distinctPurchases][0];
					enforceInvoiceBatchMap = true;
					for (const r of confirmedGrnRows) {
						originalQtyByBatch.set(
							r.batchId,
							(originalQtyByBatch.get(r.batchId) || 0) + Number(r.quantity || 0)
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
			}
		}

		if (enforceInvoiceBatchMap) {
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

		// Verify total requested purchase_return per batch never exceeds locked quantityRemaining
		if (input.returnType === 'purchase_return') {
			for (const [batchId, reqQty] of batchReqTotals.entries()) {
				const batch = batchById.get(batchId)!;
				if (Number(batch.quantityRemaining || 0) < reqQty) {
					throw new ReturnError(
						'INSUFFICIENT_STOCK',
						`Insufficient stock in batch ${batch.batchNo} for purchase return (Available: ${batch.quantityRemaining}, Returning: ${reqQty})`,
						409
					);
				}
			}
		}

		// 3. Insert Return Header with tenant storeId & resolved supplierId
		const [newReturn] = await tx
			.insert(returnsTable)
			.values({
				storeId: resolvedStoreId,
				supplierId: input.returnType === 'purchase_return' ? effectiveSupplierId : null,
				returnType: input.returnType,
				originalSaleId: input.returnType === 'sales_return' ? input.originalSaleId : null,
				originalPurchaseId: input.returnType === 'purchase_return' ? effectivePurchaseId : null,
				reason: String(input.reason).trim(),
				createdBy: userId
			})
			.returning();

		await logSyncOutbox(tx, 'returns', newReturn.id, 'insert', newReturn, resolvedStoreId);

		// 4. Insert return items, deduct/increment locked batch stock, and append stock events
		for (const item of validatedItems) {
			const batch = batchById.get(item.batchId)!;
			const delta = input.returnType === 'sales_return' ? item.quantity : -item.quantity;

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

		// 5. Reconcile linked purchase dueAmount & supplier outstandingBalance so Dashboard / Purchases
		// payables remain consistent with the Supplier Khata ledger.
		if (input.returnType === 'purchase_return' && totalReturnPaise > 0) {
			if (effectivePurchaseId) {
				const [linkedPurchase] = await tx
					.select()
					.from(purchasesTable)
					.where(eq(purchasesTable.id, effectivePurchaseId))
					.for('update');
				if (linkedPurchase && linkedPurchase.status !== 'cancelled') {
					const currentDuePaise = toPaise(linkedPurchase.dueAmount || 0);
					if (currentDuePaise > 0) {
						const nextDuePaise = Math.max(0, currentDuePaise - totalReturnPaise);
						const paidPaise = toPaise(linkedPurchase.paidAmount || 0);
						const nextPaymentStatus =
							nextDuePaise === 0
								? 'paid'
								: paidPaise > 0
									? 'partial'
									: linkedPurchase.paymentStatus;
						const [updatedPurchase] = await tx
							.update(purchasesTable)
							.set({
								dueAmount: fromPaise(nextDuePaise),
								paymentStatus: nextPaymentStatus,
								syncVersion: sql`${purchasesTable.syncVersion} + 1`,
								updatedAt: new Date()
							})
							.where(eq(purchasesTable.id, effectivePurchaseId))
							.returning();
						if (updatedPurchase) {
							await logSyncOutbox(
								tx,
								'purchases',
								updatedPurchase.id,
								'update',
								updatedPurchase,
								resolvedStoreId
							);
						}
					}
				}
			}

			if (effectiveSupplierId) {
				const [supp] = await tx
					.select()
					.from(suppliersTable)
					.where(eq(suppliersTable.id, effectiveSupplierId))
					.for('update');
				if (supp) {
					const currentOutPaise = toPaise(supp.outstandingBalance || 0);
					const nextOutPaise = Math.max(0, currentOutPaise - totalReturnPaise);
					if (nextOutPaise !== currentOutPaise) {
						const [updatedSupp] = await tx
							.update(suppliersTable)
							.set({
								outstandingBalance: fromPaise(nextOutPaise),
								syncVersion: sql`${suppliersTable.syncVersion} + 1`,
								updatedAt: new Date()
							})
							.where(eq(suppliersTable.id, effectiveSupplierId))
							.returning();
						if (updatedSupp) {
							await logSyncOutbox(
								tx,
								'suppliers',
								updatedSupp.id,
								'update',
								updatedSupp,
								resolvedStoreId
							);
						}
					}
				}
			}
		}

		await logAudit(tx, {
			storeId: resolvedStoreId,
			entityType: 'return',
			entityId: newReturn.id,
			action: 'create',
			performedBy: userId,
			afterValue: {
				returnType: input.returnType,
				originalSaleId: input.returnType === 'sales_return' ? input.originalSaleId || null : null,
				originalPurchaseId: effectivePurchaseId,
				supplierId: effectiveSupplierId,
				totalAmount: fromPaise(totalReturnPaise),
				reason: String(input.reason).trim(),
				itemCount: validatedItems.length
			}
		});

		return newReturn;
	});
}
