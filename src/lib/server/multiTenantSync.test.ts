import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	productsTable,
	batchesTable,
	batchStockEventsTable,
	syncOutboxTable
} from '$lib/server/db/schema.js';
import { GET as pullSync } from '../../routes/api/sync/pull/+server.js';
import { POST as pushSync } from '../../routes/api/sync/push/+server.js';
import { eq, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

describe('Phase 3: Store PC Sync Engine Hardening & Tenant Isolation', () => {
	const runId = Math.random().toString(36).substring(2, 8);
	const slugA = `sync-rk-${runId}`;
	const slugB = `sync-np-${runId}`;

	let storeA: any;
	let storeB: any;
	let userA: any;
	let userB: any;

	beforeAll(async () => {
		const [sA] = await db
			.insert(storesTable)
			.values({
				name: 'RK Sync Pharmacy',
				slug: slugA,
				isActive: true,
				invoicePrefix: 'RK'
			})
			.returning();
		storeA = sA;

		const [sB] = await db
			.insert(storesTable)
			.values({
				name: 'NP Sync Pharmacy',
				slug: slugB,
				isActive: true,
				invoicePrefix: 'NP'
			})
			.returning();
		storeB = sB;

		userA = {
			id: uuidv4(),
			role: 'owner_admin',
			storeId: storeA.id,
			username: `admin_rk_${runId}`
		};

		userB = {
			id: uuidv4(),
			role: 'owner_admin',
			storeId: storeB.id,
			username: `admin_np_${runId}`
		};
	});

	afterAll(async () => {
		const storeIds = [storeA?.id, storeB?.id].filter(Boolean);
		if (storeIds.length > 0) {
			await db.delete(syncOutboxTable).where(inArray(syncOutboxTable.storeId, storeIds));
			const prods = await db
				.select({ id: productsTable.id })
				.from(productsTable)
				.where(inArray(productsTable.storeId, storeIds));
			const prodIds = prods.map((p) => p.id);
			if (prodIds.length > 0) {
				const batches = await db
					.select({ id: batchesTable.id })
					.from(batchesTable)
					.where(inArray(batchesTable.productId, prodIds));
				const batchIds = batches.map((b) => b.id);
				if (batchIds.length > 0) {
					await db
						.delete(batchStockEventsTable)
						.where(inArray(batchStockEventsTable.batchId, batchIds));
					await db.delete(batchesTable).where(inArray(batchesTable.id, batchIds));
				}
				await db.delete(productsTable).where(inArray(productsTable.id, prodIds));
			}
			await db.delete(storesTable).where(inArray(storesTable.id, storeIds));
		}
	});

	it('should strictly isolate GET /api/sync/pull between Store A and Store B', async () => {
		const outboxAId = uuidv4();
		const outboxBId = uuidv4();

		await db.insert(syncOutboxTable).values([
			{
				id: outboxAId,
				storeId: storeA.id,
				tableName: 'products',
				rowId: uuidv4(),
				operation: 'insert',
				targetNode: 'store_server',
				payload: { name: 'Item A' }
			},
			{
				id: outboxBId,
				storeId: storeB.id,
				tableName: 'products',
				rowId: uuidv4(),
				operation: 'insert',
				targetNode: 'store_server',
				payload: { name: 'Item B' }
			}
		]);

		// Pull as User A (Store A)
		const reqA: any = {
			url: new URL('http://localhost/api/sync/pull?clientId=store_server'),
			locals: { user: userA }
		};
		const resA = await pullSync(reqA);
		expect(resA.status).toBe(200);
		const dataA = await resA.json();
		const pulledAIds = dataA.items.map((i: any) => i.id);

		expect(pulledAIds).toContain(outboxAId);
		expect(pulledAIds).not.toContain(outboxBId);

		// Pull as User B (Store B)
		const reqB: any = {
			url: new URL('http://localhost/api/sync/pull?clientId=store_server'),
			locals: { user: userB }
		};
		const resB = await pullSync(reqB);
		expect(resB.status).toBe(200);
		const dataB = await resB.json();
		const pulledBIds = dataB.items.map((i: any) => i.id);

		expect(pulledBIds).toContain(outboxBId);
		expect(pulledBIds).not.toContain(outboxAId);
	});

	it('should reject POST /api/sync/push when payload attempts to spoof another tenant storeId', async () => {
		const spoofedId = uuidv4();
		const req: any = {
			request: {
				json: async () => ({
					items: [
						{
							id: uuidv4(),
							tableName: 'products',
							rowId: spoofedId,
							operation: 'insert',
							payload: {
								id: spoofedId,
								storeId: storeB.id, // User A trying to inject into Store B!
								name: `Spoofed Product ${runId}`,
								mrp: '50'
							}
						}
					]
				})
			},
			locals: { user: userA }
		};

		const res = await pushSync(req);
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.results[0].status).toBe('error');
		expect(body.results[0].reason).toContain('Tenant mismatch');

		// Ensure record was never created in DB
		const check = await db.select().from(productsTable).where(eq(productsTable.id, spoofedId));
		expect(check.length).toBe(0);
	});

	it('should prevent cross-tenant LWW overwrites in POST /api/sync/push', async () => {
		// Create a product legitimate to Store B
		const prodBId = uuidv4();
		await db.insert(productsTable).values({
			id: prodBId,
			storeId: storeB.id,
			name: `Legit Store B Product ${runId}`,
			mrp: '100'
		});

		// User A attempts to overwrite Store B's product via sync push
		const req: any = {
			request: {
				json: async () => ({
					items: [
						{
							id: uuidv4(),
							tableName: 'products',
							rowId: prodBId,
							operation: 'update',
							payload: {
								id: prodBId,
								name: 'Hacked Name by Store A',
								updatedAt: new Date(Date.now() + 100000).toISOString()
							}
						}
					]
				})
			},
			locals: { user: userA }
		};

		const res = await pushSync(req);
		const body = await res.json();
		expect(body.results[0].status).toBe('error');
		expect(body.results[0].reason).toContain('Cross-tenant mutation forbidden');

		// Verify original product remained unchanged
		const [verify] = await db.select().from(productsTable).where(eq(productsTable.id, prodBId));
		expect(verify.name).toBe(`Legit Store B Product ${runId}`);
		expect(verify.storeId).toBe(storeB.id);
	});

	it('should prevent cross-tenant stock event manipulation in POST /api/sync/push', async () => {
		// Create product and batch for Store B
		const prodBId = uuidv4();
		const batchBId = uuidv4();
		await db.insert(productsTable).values({
			id: prodBId,
			storeId: storeB.id,
			name: `Store B Stock Item ${runId}`,
			mrp: '150'
		});
		await db.insert(batchesTable).values({
			id: batchBId,
			productId: prodBId,
			batchNo: 'B-TEST',
			expiryDate: '2028-01-01',
			quantityReceived: '50',
			quantityRemaining: '50',
			mrp: '150'
		});

		// User A attempts to tamper with Store B's stock using batch_stock_events
		const eventId = uuidv4();
		const req: any = {
			request: {
				json: async () => ({
					items: [
						{
							id: uuidv4(),
							tableName: 'batch_stock_events',
							rowId: eventId,
							operation: 'insert',
							payload: {
								id: eventId,
								batchId: batchBId,
								delta: -40,
								eventType: 'adjustment'
							}
						}
					]
				})
			},
			locals: { user: userA }
		};

		const res = await pushSync(req);
		const body = await res.json();
		expect(body.results[0].status).toBe('error');
		expect(body.results[0].reason).toContain('Cross-tenant mutation forbidden');

		// Verify Store B batch stock remains 50
		const [verifyBatch] = await db.select().from(batchesTable).where(eq(batchesTable.id, batchBId));
		expect(Number(verifyBatch.quantityRemaining)).toBe(50);
	});
});
