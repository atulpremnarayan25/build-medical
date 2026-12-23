import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	productsTable,
	productUnitsTable,
	batchesTable,
	batchStockEventsTable,
	customersTable,
	salesTable,
	saleItemsTable,
	invoiceSequencesTable,
	syncOutboxTable
} from '$lib/server/db/schema.js';
import { GET as getStoreInfo } from '../../routes/api/storefront/[storeSlug]/info/+server.js';
import { GET as getStoreProducts } from '../../routes/api/storefront/[storeSlug]/products/+server.js';
import { POST as placeStoreOrder } from '../../routes/api/storefront/[storeSlug]/orders/+server.js';
import { eq, and, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

describe('Phase 5: Multi-Tenant E-Commerce Storefront Engine', () => {
	const runId = Math.random().toString(36).substring(2, 8);
	const slugRK = `rk-shop-${runId}`;
	const slugNP = `np-shop-${runId}`;

	let storeRK: any;
	let storeNP: any;

	let prodRK: any;
	let batchRK: any;

	let prodNP: any;
	let batchNP: any;

	beforeAll(async () => {
		// Create Store RK
		const [sA] = await db
			.insert(storesTable)
			.values({
				name: 'RK Pharmacy & Meds',
				slug: slugRK,
				description: 'Trusted neighborhood pharmacy in RK enclave',
				phone: '9876543210',
				address: 'Shop 12, RK Market',
				invoicePrefix: 'RK',
				isActive: true
			})
			.returning();
		storeRK = sA;

		// Create Store NP
		const [sB] = await db
			.insert(storesTable)
			.values({
				name: 'NP Drug Store',
				slug: slugNP,
				description: 'Quality medicines since 1995',
				phone: '9123456789',
				address: 'Shop 4, NP Square',
				invoicePrefix: 'NP',
				isActive: true
			})
			.returning();
		storeNP = sB;

		// Products for RK
		const [pR] = await db
			.insert(productsTable)
			.values({
				id: uuidv4(),
				storeId: storeRK.id,
				name: `RK Calpol 500 ${runId}`,
				genericName: 'Paracetamol 500mg',
				category: 'Antipyretic',
				manufacturer: 'GSK',
				mrp: '30.00',
				sellingRate: '25.00',
				purchaseRate: '18.00',
				baseUnit: 'Strip',
				packSize: 10,
				drugSchedule: 'none'
			})
			.returning();
		prodRK = pR;

		await db.insert(productUnitsTable).values({
			productId: prodRK.id,
			unitName: 'Strip',
			conversionToBase: '1',
			retailPrice: '25.00',
			wholesalePrice: '20.00',
			isBaseUnit: true
		});

		const [bR] = await db
			.insert(batchesTable)
			.values({
				id: uuidv4(),
				productId: prodRK.id,
				batchNo: `BATCH-RK-${runId}`,
				expiryDate: '2028-12-31',
				quantityReceived: '100',
				quantityRemaining: '100',
				mrp: '30.00',
				purchasePrice: '18.00'
			})
			.returning();
		batchRK = bR;

		// Products for NP
		const [pN] = await db
			.insert(productsTable)
			.values({
				id: uuidv4(),
				storeId: storeNP.id,
				name: `NP Azithral 500 ${runId}`,
				genericName: 'Azithromycin 500mg',
				category: 'Antibiotic',
				manufacturer: 'Alembic',
				mrp: '120.00',
				sellingRate: '110.00',
				purchaseRate: '85.00',
				baseUnit: 'Strip',
				packSize: 5,
				drugSchedule: 'H'
			})
			.returning();
		prodNP = pN;

		await db.insert(productUnitsTable).values({
			productId: prodNP.id,
			unitName: 'Strip',
			conversionToBase: '1',
			retailPrice: '110.00',
			wholesalePrice: '95.00',
			isBaseUnit: true
		});

		const [bN] = await db
			.insert(batchesTable)
			.values({
				id: uuidv4(),
				productId: prodNP.id,
				batchNo: `BATCH-NP-${runId}`,
				expiryDate: '2028-12-31',
				quantityReceived: '50',
				quantityRemaining: '50',
				mrp: '120.00',
				purchasePrice: '85.00'
			})
			.returning();
		batchNP = bN;
	});

	afterAll(async () => {
		const storeIds = [storeRK?.id, storeNP?.id].filter(Boolean);
		if (storeIds.length > 0) {
			const sales = await db
				.select({ id: salesTable.id })
				.from(salesTable)
				.where(inArray(salesTable.storeId, storeIds));
			const saleIds = sales.map((s) => s.id);
			if (saleIds.length > 0) {
				await db.delete(saleItemsTable).where(inArray(saleItemsTable.saleId, saleIds));
				await db.delete(salesTable).where(inArray(salesTable.id, saleIds));
			}

			await db.delete(syncOutboxTable).where(inArray(syncOutboxTable.storeId, storeIds));
			await db.delete(customersTable).where(inArray(customersTable.storeId, storeIds));
			await db
				.delete(invoiceSequencesTable)
				.where(inArray(invoiceSequencesTable.storeId, storeIds));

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
				await db.delete(productUnitsTable).where(inArray(productUnitsTable.productId, prodIds));
				await db.delete(productsTable).where(inArray(productsTable.id, prodIds));
			}

			await db.delete(storesTable).where(inArray(storesTable.id, storeIds));
		}
	});

	it('should return store profile for public GET /api/storefront/[storeSlug]/info', async () => {
		const resRK = await getStoreInfo({ params: { storeSlug: slugRK } } as any);
		expect(resRK.status).toBe(200);
		const jsonRK = await resRK.json();
		expect(jsonRK.data.name).toBe('RK Pharmacy & Meds');
		expect(jsonRK.data.slug).toBe(slugRK);
		expect(jsonRK.data.phone).toBe('9876543210');

		const resNP = await getStoreInfo({ params: { storeSlug: slugNP } } as any);
		expect(resNP.status).toBe(200);
		const jsonNP = await resNP.json();
		expect(jsonNP.data.name).toBe('NP Drug Store');
		expect(jsonNP.data.slug).toBe(slugNP);

		const resMissing = await getStoreInfo({ params: { storeSlug: 'unknown-slug-999' } } as any);
		expect(resMissing.status).toBe(404);
	});

	it('should strictly isolate product catalogs in GET /api/storefront/[storeSlug]/products', async () => {
		// Fetch Store RK catalog
		const resRK = await getStoreProducts({
			params: { storeSlug: slugRK },
			url: new URL(`http://localhost/api/storefront/${slugRK}/products`)
		} as any);
		expect(resRK.status).toBe(200);
		const dataRK = await resRK.json();
		const rkProductIds = dataRK.data.products.map((p: any) => p.id);

		expect(rkProductIds).toContain(prodRK.id);
		expect(rkProductIds).not.toContain(prodNP.id);

		const calpol = dataRK.data.products.find((p: any) => p.id === prodRK.id);
		expect(calpol.inStock).toBe(true);
		expect(calpol.totalStock).toBe(100);
		expect(calpol.sellingRate).toBe(25);
		expect(calpol.prescriptionRequired).toBe(false);

		// Fetch Store NP catalog
		const resNP = await getStoreProducts({
			params: { storeSlug: slugNP },
			url: new URL(`http://localhost/api/storefront/${slugNP}/products`)
		} as any);
		expect(resNP.status).toBe(200);
		const dataNP = await resNP.json();
		const npProductIds = dataNP.data.products.map((p: any) => p.id);

		expect(npProductIds).toContain(prodNP.id);
		expect(npProductIds).not.toContain(prodRK.id);

		const azithral = dataNP.data.products.find((p: any) => p.id === prodNP.id);
		expect(azithral.inStock).toBe(true);
		expect(azithral.totalStock).toBe(50);
		expect(azithral.prescriptionRequired).toBe(true); // Schedule H
	});

	it('should allow online patients to place an order via POST /api/storefront/[storeSlug]/orders', async () => {
		const orderPayload = {
			customerName: 'Aarav Sharma',
			customerPhone: '9988776655',
			deliveryAddress: 'Flat 302, Sunrise Apartments, RK Road',
			notes: 'Please ring the doorbell',
			items: [
				{
					productId: prodRK.id,
					quantity: 2
				}
			]
		};

		const res = await placeStoreOrder({
			params: { storeSlug: slugRK },
			request: {
				json: async () => orderPayload
			}
		} as any);

		expect(res.status).toBe(201);
		const body = await res.json();
		expect(body.data.orderId).toBeDefined();
		expect(body.data.invoiceNumber).toMatch(/^RK-/);
		expect(body.data.status).toBe('online_pending');
		expect(body.data.totalAmount).toBeGreaterThan(0);

		// Verify sale in DB
		const [sale] = await db.select().from(salesTable).where(eq(salesTable.id, body.data.orderId));
		expect(sale).toBeDefined();
		expect(sale.storeId).toBe(storeRK.id);
		expect(sale.status).toBe('online_pending');
		expect(sale.notes).toContain('Sunrise Apartments');

		// Verify unauthenticated storefront order remains walk-in (customerId = null)
		// so unverified phone numbers cannot attach unpaid credit debt to a Khata party
		expect(sale.customerId).toBeNull();
		expect(sale.patientName).toBe('Aarav Sharma');
		expect(sale.notes).toContain('9988776655');

		const [cust] = await db
			.select()
			.from(customersTable)
			.where(
				and(eq(customersTable.storeId, storeRK.id), eq(customersTable.contactPhone, '9988776655'))
			);
		expect(cust).toBeUndefined();

		// Verify inventory was deducted by 2
		const [updatedBatch] = await db
			.select()
			.from(batchesTable)
			.where(eq(batchesTable.id, batchRK.id));
		expect(Number(updatedBatch.quantityRemaining)).toBe(98);
	});

	it('should reject storefront order if item belongs to another store', async () => {
		const crossOrderPayload = {
			customerName: 'Hacker Joe',
			customerPhone: '9988001122',
			items: [
				{
					productId: prodNP.id, // Store NP product!
					quantity: 1
				}
			]
		};

		// Attempting to order Store NP product from Store RK's storefront
		const res = await placeStoreOrder({
			params: { storeSlug: slugRK },
			request: {
				json: async () => crossOrderPayload
			}
		} as any);

		expect(res.status).toBe(400);
		const body = await res.json();
		expect(body.error?.message).toContain('do not belong to this pharmacy storefront');
	});
});
