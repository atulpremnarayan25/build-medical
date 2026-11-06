import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index';
import * as schema from '$lib/server/db/schema';
import { eq, sql } from 'drizzle-orm';
import type { AnyPgTable } from 'drizzle-orm/pg-core';

// Map string names to schema tables (strictly transactional & domain tables; exclude users, stores, sessions, audit_log, settings)
const tableMap: Record<string, AnyPgTable> = {
	products: schema.productsTable,
	product_units: schema.productUnitsTable,
	batches: schema.batchesTable,
	batch_stock_events: schema.batchStockEventsTable,
	suppliers: schema.suppliersTable,
	customers: schema.customersTable,
	purchases: schema.purchasesTable,
	purchase_items: schema.purchaseItemsTable,
	sales: schema.salesTable,
	sale_items: schema.saleItemsTable,
	payments: schema.paymentsTable,
	returns: schema.returnsTable,
	return_items: schema.returnItemsTable
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	if (locals.user.role !== 'owner_admin') {
		return json({ error: 'Forbidden: Admin role required for database sync operations' }, { status: 403 });
	}

	const body = await request.json();
	const items: schema.SyncOutboxEntry[] = body.items || [];

	const results = [];

	// Apply each item
	for (const item of items) {
		try {
			await db.transaction(async (tx) => {
				const table = tableMap[item.tableName];
				if (!table) throw new Error(`Unknown table: ${item.tableName}`);
				const payload = { ...(item.payload as any) };

				// Multi-tenant security guard:
				const storeScopedTables = new Set(['products', 'customers', 'suppliers', 'sales', 'purchases', 'payments']);
				if (locals.user?.storeId) {
					if (payload.storeId && payload.storeId !== locals.user.storeId) {
						throw new Error('Tenant mismatch in sync payload: storeId does not match authenticated user');
					}
					if (storeScopedTables.has(item.tableName)) {
						payload.storeId = locals.user.storeId;
					}
				}

				if (item.tableName === 'batch_stock_events') {
					// Delta replay for stock events
					// A new event from remote comes in. We insert it locally if it doesn't exist.
					if (item.operation === 'insert' || item.operation === 'update') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length === 0) {
							// Ensure target batch belongs to user's store
							if (locals.user?.storeId && payload.batchId) {
								const [targetBatch] = await tx
									.select({ productId: schema.batchesTable.productId })
									.from(schema.batchesTable)
									.where(eq(schema.batchesTable.id, payload.batchId))
									.limit(1);
								if (targetBatch) {
									const [targetProd] = await tx
										.select({ storeId: schema.productsTable.storeId })
										.from(schema.productsTable)
										.where(eq(schema.productsTable.id, targetBatch.productId))
										.limit(1);
									if (targetProd && targetProd.storeId && targetProd.storeId !== locals.user.storeId) {
										throw new Error('Cross-tenant mutation forbidden: target batch belongs to another store');
									}
								}
							}

							await tx.insert(table as any).values(payload);

							// And apply the delta to the local batch!
							const delta = Number(payload.delta);
							if (!isNaN(delta)) {
								await tx
									.update(schema.batchesTable)
									.set({
										quantityRemaining: sql`${schema.batchesTable.quantityRemaining} + ${delta}`
									})
									.where(eq(schema.batchesTable.id, payload.batchId));
							}
						}
					} else if (item.operation === 'delete') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length > 0) {
							const deltaToRevert = Number(existing[0].delta);
							await tx.delete(table as any).where(eq((table as any).id, item.rowId));
							if (!isNaN(deltaToRevert)) {
								// Undo the local batch delta
								await tx
									.update(schema.batchesTable)
									.set({
										quantityRemaining: sql`${schema.batchesTable.quantityRemaining} - ${deltaToRevert}`
									})
									.where(eq(schema.batchesTable.id, existing[0].batchId));
							}
						}
					}
				} else {
					// LWW for normal tables
					if (item.operation === 'insert' || item.operation === 'update') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length === 0) {
							await tx.insert(table as any).values(payload);
						} else {
							// Prevent overwriting a record belonging to another store
							if (existing[0].storeId && locals.user?.storeId && existing[0].storeId !== locals.user.storeId) {
								throw new Error('Cross-tenant mutation forbidden: existing record belongs to another store');
							}

							const remoteUpdatedDate = new Date(payload.updatedAt || payload.created_at || 0);
							const localUpdatedDate = new Date(
								existing[0].updatedAt || existing[0].created_at || 0
							);
							// Apply LWW
							if (remoteUpdatedDate > localUpdatedDate) {
								await tx
									.update(table as any)
									.set(payload)
									.where(eq((table as any).id, item.rowId));
							}
						}
					} else if (item.operation === 'delete') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length > 0) {
							if (existing[0].storeId && locals.user?.storeId && existing[0].storeId !== locals.user.storeId) {
								throw new Error('Cross-tenant delete forbidden: existing record belongs to another store');
							}
							await tx.delete(table as any).where(eq((table as any).id, item.rowId));
						}
					}
				}
			});
			results.push({ id: item.id, status: 'ok' });
		} catch (e: any) {
			console.error(`Failed to apply sync item ${item.id}`, e);
			results.push({ id: item.id, status: 'error', reason: e.message });
		}
	}

	return json({ results });
};
