import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index';
import * as schema from '$lib/server/db/schema';
import { eq, and, gte, sql } from 'drizzle-orm';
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

const MAX_SYNC_BATCH = 500;
const STORE_SCOPED_TABLES = new Set([
	'products',
	'customers',
	'suppliers',
	'sales',
	'purchases',
	'payments'
]);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function sanitizePayload(raw: unknown): Record<string, any> {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		throw new Error('Sync payload must be a JSON object');
	}
	const clean: Record<string, any> = {};
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
		if (!FORBIDDEN_KEYS.has(k)) {
			clean[k] = v;
		}
	}
	return clean;
}

async function getStoreIdForProduct(tx: Tx, productId?: string | null): Promise<string | null> {
	if (!productId) return null;
	const [row] = await tx
		.select({ storeId: schema.productsTable.storeId })
		.from(schema.productsTable)
		.where(eq(schema.productsTable.id, productId))
		.limit(1);
	return row?.storeId ?? null;
}

async function getStoreIdForBatch(tx: Tx, batchId?: string | null): Promise<string | null> {
	if (!batchId) return null;
	const [row] = await tx
		.select({ storeId: schema.productsTable.storeId })
		.from(schema.batchesTable)
		.innerJoin(schema.productsTable, eq(schema.batchesTable.productId, schema.productsTable.id))
		.where(eq(schema.batchesTable.id, batchId))
		.limit(1);
	return row?.storeId ?? null;
}

async function getStoreIdForSale(tx: Tx, saleId?: string | null): Promise<string | null> {
	if (!saleId) return null;
	const [row] = await tx
		.select({ storeId: schema.salesTable.storeId })
		.from(schema.salesTable)
		.where(eq(schema.salesTable.id, saleId))
		.limit(1);
	return row?.storeId ?? null;
}

async function getStoreIdForPurchase(tx: Tx, purchaseId?: string | null): Promise<string | null> {
	if (!purchaseId) return null;
	const [row] = await tx
		.select({ storeId: schema.purchasesTable.storeId })
		.from(schema.purchasesTable)
		.where(eq(schema.purchasesTable.id, purchaseId))
		.limit(1);
	return row?.storeId ?? null;
}

function assertTenant(
	ownerStoreId: string | null,
	userStoreId: string | undefined,
	context: string
) {
	if (!userStoreId) return;
	if (!ownerStoreId) {
		throw new Error(`Cross-tenant ${context} forbidden: unable to verify record tenant ownership`);
	}
	if (ownerStoreId !== userStoreId) {
		throw new Error(`Cross-tenant ${context} forbidden: record belongs to another store`);
	}
}

async function assertRecordTenant(
	tx: Tx,
	tableName: string,
	record: Record<string, any>,
	userStoreId: string | undefined,
	context: string
) {
	if (STORE_SCOPED_TABLES.has(tableName)) {
		assertTenant(record.storeId ?? null, userStoreId, context);
		return;
	}
	if (tableName === 'product_units' || tableName === 'batches') {
		assertTenant(await getStoreIdForProduct(tx, record.productId), userStoreId, context);
		return;
	}
	if (tableName === 'batch_stock_events') {
		assertTenant(await getStoreIdForBatch(tx, record.batchId), userStoreId, context);
		return;
	}
	if (tableName === 'sale_items') {
		assertTenant(await getStoreIdForSale(tx, record.saleId), userStoreId, context);
		return;
	}
	if (tableName === 'purchase_items') {
		assertTenant(await getStoreIdForPurchase(tx, record.purchaseId), userStoreId, context);
		return;
	}
	if (tableName === 'returns') {
		const hasSale = Boolean(record.originalSaleId);
		const hasPurchase = Boolean(record.originalPurchaseId);
		if (!hasSale && !hasPurchase) {
			assertTenant(null, userStoreId, context);
			return;
		}
		if (hasSale) {
			assertTenant(await getStoreIdForSale(tx, record.originalSaleId), userStoreId, context);
		}
		if (hasPurchase) {
			assertTenant(
				await getStoreIdForPurchase(tx, record.originalPurchaseId),
				userStoreId,
				context
			);
		}
		return;
	}
	if (tableName === 'return_items') {
		assertTenant(await getStoreIdForBatch(tx, record.batchId), userStoreId, context);
		return;
	}
	assertTenant(null, userStoreId, context);
}

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	if (locals.user.role !== 'owner_admin') {
		return json(
			{ error: 'Forbidden: Admin role required for database sync operations' },
			{ status: 403 }
		);
	}

	const body = await request.json();
	const items: schema.SyncOutboxEntry[] = Array.isArray(body.items) ? body.items : [];

	if (items.length > MAX_SYNC_BATCH) {
		return json(
			{ error: `Sync batch exceeds maximum size of ${MAX_SYNC_BATCH}` },
			{ status: 400 }
		);
	}

	const userStoreId = locals.user.storeId;
	const results = [];

	for (const item of items) {
		try {
			await db.transaction(async (tx) => {
				if (!Object.hasOwn(tableMap, item.tableName)) {
					throw new Error(`Unknown table: ${item.tableName}`);
				}
				const table = tableMap[item.tableName];
				const payload = sanitizePayload(item.payload);

				// Enforce PK consistency so payload cannot target a different row than item.rowId
				if (payload.id !== undefined && payload.id !== item.rowId) {
					throw new Error('Sync payload id does not match rowId');
				}
				payload.id = item.rowId;

				// Prevent future-timestamp poisoning in LWW comparisons
				if (payload.updatedAt) {
					const ts = new Date(payload.updatedAt).getTime();
					const maxFuture = Date.now() + 5 * 60 * 1000;
					if (Number.isNaN(ts) || ts > maxFuture) {
						payload.updatedAt = new Date().toISOString();
					}
				}

				if (userStoreId) {
					if (payload.storeId && payload.storeId !== userStoreId) {
						throw new Error(
							'Tenant mismatch in sync payload: storeId does not match authenticated user'
						);
					}
					if (STORE_SCOPED_TABLES.has(item.tableName)) {
						payload.storeId = userStoreId;
					} else if (item.operation === 'insert' || item.operation === 'update') {
						await assertRecordTenant(tx, item.tableName, payload, userStoreId, 'mutation');
					}
				}

				if (item.tableName === 'batch_stock_events') {
					if (item.operation === 'insert' || item.operation === 'update') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length === 0) {
							const delta = Number(payload.delta);
							if (!Number.isFinite(delta)) {
								throw new Error('Invalid stock event delta');
							}

							const batchStoreId = await getStoreIdForBatch(tx, payload.batchId);
							assertTenant(batchStoreId, userStoreId, 'mutation');

							await tx.insert(table as any).values(payload);

							const updateWhere =
								delta < 0
									? and(
											eq(schema.batchesTable.id, payload.batchId),
											gte(schema.batchesTable.quantityRemaining, String(Math.abs(delta)))
										)
									: eq(schema.batchesTable.id, payload.batchId);
							const [updatedBatch] = await tx
								.update(schema.batchesTable)
								.set({
									quantityRemaining: sql`${schema.batchesTable.quantityRemaining} + ${delta}`,
									syncVersion: sql`${schema.batchesTable.syncVersion} + 1`
								})
								.where(updateWhere)
								.returning();
							if (!updatedBatch) {
								throw new Error('Insufficient stock to apply batch_stock_events delta');
							}
						}
					} else if (item.operation === 'delete') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length > 0) {
							const existingStoreId = await getStoreIdForBatch(tx, existing[0].batchId);
							assertTenant(existingStoreId, userStoreId, 'delete');

							const deltaToRevert = Number(existing[0].delta);
							await tx.delete(table as any).where(eq((table as any).id, item.rowId));
							if (Number.isFinite(deltaToRevert)) {
								await tx
									.update(schema.batchesTable)
									.set({
										quantityRemaining: sql`${schema.batchesTable.quantityRemaining} - ${deltaToRevert}`,
										syncVersion: sql`${schema.batchesTable.syncVersion} + 1`
									})
									.where(eq(schema.batchesTable.id, existing[0].batchId));
							}
						}
					}
				} else {
					if (item.operation === 'insert' || item.operation === 'update') {
						const existing = await tx
							.select()
							.from(table as any)
							.where(eq((table as any).id, item.rowId))
							.limit(1);
						if (existing.length === 0) {
							await tx.insert(table as any).values(payload);
						} else {
							await assertRecordTenant(tx, item.tableName, existing[0], userStoreId, 'mutation');

							const remoteUpdatedDate = new Date(payload.updatedAt || payload.created_at || 0);
							const localUpdatedDate = new Date(
								existing[0].updatedAt || existing[0].created_at || 0
							);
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
							await assertRecordTenant(tx, item.tableName, existing[0], userStoreId, 'delete');
							await tx.delete(table as any).where(eq((table as any).id, item.rowId));
						}
					}
				}
			});
			results.push({ id: item.id, status: 'ok' });
		} catch (e: any) {
			console.error(`Failed to apply sync item ${item.id}`, e);
			const msg = String(e?.message || '');
			const isClientError =
				msg.includes('Cross-tenant') ||
				msg.includes('Tenant mismatch') ||
				msg.includes('Unknown table') ||
				msg.includes('Sync payload') ||
				msg.includes('Invalid stock event') ||
				msg.includes('Insufficient stock');
			results.push({
				id: item.id,
				status: 'error',
				reason: isClientError ? msg : 'Failed to apply sync item'
			});
		}
	}

	return json({ results });
};
