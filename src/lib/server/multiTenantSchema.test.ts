import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from './db/index.js';
import {
	storesTable,
	productsTable,
	salesTable,
	invoiceSequencesTable,
	syncOutboxTable
} from './db/schema.js';
import { eq, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

describe('Phase 1: Multi-Tenant Schema Integrity & Isolation', () => {
	let storeAId: string;
	let storeBId: string;
	const runId = Math.random().toString(36).substring(2, 8);
	const slugA = `rk-meds-${runId}`;
	const slugB = `np-pharma-${runId}`;

	beforeAll(async () => {
		storeAId = uuidv4();
		storeBId = uuidv4();

		// Seed Store RK and Store NP
		await db.insert(storesTable).values([
			{
				id: storeAId,
				name: 'RK Medicals',
				slug: slugA,
				description: 'Primary Store RK in Delhi',
				invoicePrefix: 'RK',
				isActive: true
			},
			{
				id: storeBId,
				name: 'NP Pharma',
				slug: slugB,
				description: 'Branch Store NP in Mumbai',
				invoicePrefix: 'NP',
				isActive: true
			}
		]);
	});

	afterAll(async () => {
		// Clean up in reverse dependency order
		await db.delete(syncOutboxTable).where(inArray(syncOutboxTable.storeId, [storeAId, storeBId]));
		await db
			.delete(invoiceSequencesTable)
			.where(inArray(invoiceSequencesTable.storeId, [storeAId, storeBId]));
		await db.delete(salesTable).where(inArray(salesTable.storeId, [storeAId, storeBId]));
		await db.delete(productsTable).where(inArray(productsTable.storeId, [storeAId, storeBId]));
		await db.delete(storesTable).where(inArray(storesTable.id, [storeAId, storeBId]));
	});

	it('enforces store slug uniqueness', async () => {
		// Attempting to create another store with slugA should fail
		await expect(
			db.insert(storesTable).values({
				name: 'Duplicate RK',
				slug: slugA
			})
		).rejects.toThrow();
	});

	it('allows two different stores to stock products with the EXACT same barcode', async () => {
		const sharedBarcode = `BARCODE-${runId}-1`;

		const [prodA] = await db
			.insert(productsTable)
			.values({
				storeId: storeAId,
				name: 'Paracetamol 650mg (Store RK)',
				barcode: sharedBarcode,
				mrp: '30.00',
				sellingRate: '28.00',
				purchaseRate: '20.00'
			})
			.returning();

		const [prodB] = await db
			.insert(productsTable)
			.values({
				storeId: storeBId,
				name: 'Paracetamol 650mg (Store NP)',
				barcode: sharedBarcode,
				mrp: '32.00',
				sellingRate: '30.00',
				purchaseRate: '21.00'
			})
			.returning();

		expect(prodA.id).toBeDefined();
		expect(prodB.id).toBeDefined();
		expect(prodA.barcode).toBe(sharedBarcode);
		expect(prodB.barcode).toBe(sharedBarcode);
		expect(prodA.storeId).not.toBe(prodB.storeId);
	});

	it('rejects duplicate barcodes within the SAME store', async () => {
		const duplicateBarcode = `BARCODE-${runId}-2`;

		await db.insert(productsTable).values({
			storeId: storeAId,
			name: 'Product 1',
			barcode: duplicateBarcode,
			mrp: '50.00'
		});

		// Second insert in Store A with same barcode must fail
		await expect(
			db.insert(productsTable).values({
				storeId: storeAId,
				name: 'Product 2',
				barcode: duplicateBarcode,
				mrp: '55.00'
			})
		).rejects.toThrow();
	});

	it('allows two different stores to issue the EXACT same invoice number', async () => {
		const sharedInvoiceNumber = `INV-${runId}-001`;

		const [saleA] = await db
			.insert(salesTable)
			.values({
				storeId: storeAId,
				invoiceNumber: sharedInvoiceNumber,
				totalAmount: '100.00'
			})
			.returning();

		const [saleB] = await db
			.insert(salesTable)
			.values({
				storeId: storeBId,
				invoiceNumber: sharedInvoiceNumber,
				totalAmount: '250.00'
			})
			.returning();

		expect(saleA.id).toBeDefined();
		expect(saleB.id).toBeDefined();
		expect(saleA.invoiceNumber).toBe(sharedInvoiceNumber);
		expect(saleB.invoiceNumber).toBe(sharedInvoiceNumber);
		expect(saleA.storeId).not.toBe(saleB.storeId);
	});

	it('rejects duplicate invoice numbers within the SAME store', async () => {
		const sameStoreInvoice = `INV-${runId}-SAME`;

		await db.insert(salesTable).values({
			storeId: storeAId,
			invoiceNumber: sameStoreInvoice,
			totalAmount: '150.00'
		});

		// Second insert in Store A with same invoice number must fail
		await expect(
			db.insert(salesTable).values({
				storeId: storeAId,
				invoiceNumber: sameStoreInvoice,
				totalAmount: '180.00'
			})
		).rejects.toThrow();
	});

	it('allows each store to have its own invoice sequence allocation for the same node', async () => {
		const [seqA] = await db
			.insert(invoiceSequencesTable)
			.values({
				storeId: storeAId,
				nodeId: 'store_server',
				rangeStart: 1,
				rangeEnd: 10000,
				nextValue: 1
			})
			.returning();

		const [seqB] = await db
			.insert(invoiceSequencesTable)
			.values({
				storeId: storeBId,
				nodeId: 'store_server',
				rangeStart: 1,
				rangeEnd: 10000,
				nextValue: 1
			})
			.returning();

		expect(seqA.storeId).toBe(storeAId);
		expect(seqB.storeId).toBe(storeBId);
		expect(seqA.nodeId).toBe('store_server');
		expect(seqB.nodeId).toBe('store_server');
	});

	it('records storeId on sync_outbox writes', async () => {
		const [entry] = await db
			.insert(syncOutboxTable)
			.values({
				storeId: storeAId,
				tableName: 'products',
				rowId: uuidv4(),
				operation: 'insert',
				payload: { name: 'Test Drug' },
				targetNode: 'cloud'
			})
			.returning();

		expect(entry.id).toBeDefined();
		expect(entry.storeId).toBe(storeAId);
	});
});
