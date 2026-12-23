import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	productsTable,
	productUnitsTable,
	customersTable,
	suppliersTable,
	salesTable,
	purchasesTable,
	paymentsTable,
	syncOutboxTable
} from '$lib/server/db/schema.js';
import { DbProductRepository } from '$lib/server/repositories/productRepository.js';
import { DbCustomerRepository } from '$lib/server/repositories/customerRepository.js';
import { DbSupplierRepository } from '$lib/server/repositories/supplierRepository.js';
import { DbSaleRepository } from '$lib/server/repositories/saleRepository.js';
import { DbPurchaseRepository } from '$lib/server/repositories/purchaseRepository.js';
import { DbPaymentRepository } from '$lib/server/repositories/paymentRepository.js';
import { eq, inArray } from 'drizzle-orm';

describe('Phase 2: Multi-Tenant Repository Scoping & Isolation', () => {
	const runId = Math.random().toString(36).substring(2, 8);
	const slugA = `rk-tenant-${runId}`;
	const slugB = `np-tenant-${runId}`;

	let storeA: any;
	let storeB: any;

	const productRepo = new DbProductRepository(db);
	const customerRepo = new DbCustomerRepository(db);
	const supplierRepo = new DbSupplierRepository(db);
	const saleRepo = new DbSaleRepository(db);
	const purchaseRepo = new DbPurchaseRepository(db);
	const paymentRepo = new DbPaymentRepository(db);

	beforeAll(async () => {
		const [sA] = await db
			.insert(storesTable)
			.values({
				name: 'RK Pharmacy Test',
				slug: slugA,
				isActive: true,
				invoicePrefix: 'RK'
			})
			.returning();
		storeA = sA;

		const [sB] = await db
			.insert(storesTable)
			.values({
				name: 'NP Pharmacy Test',
				slug: slugB,
				isActive: true,
				invoicePrefix: 'NP'
			})
			.returning();
		storeB = sB;
	});

	afterAll(async () => {
		const storeIds = [storeA?.id, storeB?.id].filter(Boolean);
		if (storeIds.length > 0) {
			await db.delete(syncOutboxTable).where(inArray(syncOutboxTable.storeId, storeIds));
			await db.delete(paymentsTable).where(inArray(paymentsTable.storeId, storeIds));
			await db.delete(salesTable).where(inArray(salesTable.storeId, storeIds));
			await db.delete(purchasesTable).where(inArray(purchasesTable.storeId, storeIds));
			await db.delete(customersTable).where(inArray(customersTable.storeId, storeIds));
			await db.delete(suppliersTable).where(inArray(suppliersTable.storeId, storeIds));

			const prods = await db
				.select({ id: productsTable.id })
				.from(productsTable)
				.where(inArray(productsTable.storeId, storeIds));
			const prodIds = prods.map((p) => p.id);
			if (prodIds.length > 0) {
				await db.delete(productUnitsTable).where(inArray(productUnitsTable.productId, prodIds));
				await db.delete(productsTable).where(inArray(productsTable.id, prodIds));
			}

			await db.delete(storesTable).where(inArray(storesTable.id, storeIds));
		}
	});

	it('should strictly isolate products between Store A and Store B', async () => {
		const prodA = await productRepo.create({
			storeId: storeA.id,
			name: `Paracetamol A ${runId}`,
			category: 'Tablet',
			mrp: 10,
			sellingRate: 8,
			purchaseRate: 5
		} as any);

		const prodB = await productRepo.create({
			storeId: storeB.id,
			name: `Amoxicillin B ${runId}`,
			category: 'Capsule',
			mrp: 20,
			sellingRate: 18,
			purchaseRate: 12
		} as any);

		const storeAProducts = await productRepo.getAll(storeA.id);
		const storeBProducts = await productRepo.getAll(storeB.id);

		expect(storeAProducts.some((p) => p.id === prodA.id)).toBe(true);
		expect(storeAProducts.some((p) => p.id === prodB.id)).toBe(false);

		expect(storeBProducts.some((p) => p.id === prodB.id)).toBe(true);
		expect(storeBProducts.some((p) => p.id === prodA.id)).toBe(false);

		const searchA = await productRepo.search(runId, storeA.id);
		expect(searchA.map((p) => p.id)).toEqual([prodA.id]);

		const searchB = await productRepo.search(runId, storeB.id);
		expect(searchB.map((p) => p.id)).toEqual([prodB.id]);
	});

	it('should strictly isolate customers between Store A and Store B', async () => {
		const custA = await customerRepo.create({
			storeId: storeA.id,
			name: `Customer RK ${runId}`,
			phone: '9000000001',
			customerType: 'retail'
		} as any);

		const custB = await customerRepo.create({
			storeId: storeB.id,
			name: `Customer NP ${runId}`,
			phone: '9000000002',
			customerType: 'wholesale'
		} as any);

		const storeACustomers = await customerRepo.getAll(storeA.id);
		const storeBCustomers = await customerRepo.getAll(storeB.id);

		expect(storeACustomers.some((c) => c.id === custA.id)).toBe(true);
		expect(storeACustomers.some((c) => c.id === custB.id)).toBe(false);

		expect(storeBCustomers.some((c) => c.id === custB.id)).toBe(true);
		expect(storeBCustomers.some((c) => c.id === custA.id)).toBe(false);

		const searchA = await customerRepo.search(runId, storeA.id);
		expect(searchA.map((c) => c.id)).toEqual([custA.id]);

		const searchB = await customerRepo.search(runId, storeB.id);
		expect(searchB.map((c) => c.id)).toEqual([custB.id]);
	});

	it('should strictly isolate suppliers between Store A and Store B', async () => {
		const supA = await supplierRepo.create({
			storeId: storeA.id,
			name: `Supplier RK ${runId}`,
			phone: '9111111111'
		} as any);

		const supB = await supplierRepo.create({
			storeId: storeB.id,
			name: `Supplier NP ${runId}`,
			phone: '9222222222'
		} as any);

		const storeASuppliers = await supplierRepo.getAll(storeA.id);
		const storeBSuppliers = await supplierRepo.getAll(storeB.id);

		expect(storeASuppliers.some((s) => s.id === supA.id)).toBe(true);
		expect(storeASuppliers.some((s) => s.id === supB.id)).toBe(false);

		expect(storeBSuppliers.some((s) => s.id === supB.id)).toBe(true);
		expect(storeBSuppliers.some((s) => s.id === supA.id)).toBe(false);

		const searchA = await supplierRepo.search(runId, storeA.id);
		expect(searchA.map((s) => s.id)).toEqual([supA.id]);

		const searchB = await supplierRepo.search(runId, storeB.id);
		expect(searchB.map((s) => s.id)).toEqual([supB.id]);
	});

	it('should strictly isolate sales between Store A and Store B', async () => {
		const saleA = await saleRepo.create({
			storeId: storeA.id,
			invoiceNumber: `INV-A-${runId}`,
			saleType: 'retail',
			subtotal: 100,
			grandTotal: 100,
			items: []
		} as any);

		const saleB = await saleRepo.create({
			storeId: storeB.id,
			invoiceNumber: `INV-B-${runId}`,
			saleType: 'retail',
			subtotal: 200,
			grandTotal: 200,
			items: []
		} as any);

		const storeASales = await saleRepo.getAll(100, 0, storeA.id);
		const storeBSales = await saleRepo.getAll(100, 0, storeB.id);

		expect(storeASales.some((s) => s.id === saleA.id)).toBe(true);
		expect(storeASales.some((s) => s.id === saleB.id)).toBe(false);

		expect(storeBSales.some((s) => s.id === saleB.id)).toBe(true);
		expect(storeBSales.some((s) => s.id === saleA.id)).toBe(false);
	});

	it('should strictly isolate purchases between Store A and Store B', async () => {
		const supA = await supplierRepo.create({
			storeId: storeA.id,
			name: `Purchase Supplier A ${runId}`
		} as any);

		const supB = await supplierRepo.create({
			storeId: storeB.id,
			name: `Purchase Supplier B ${runId}`
		} as any);

		const purA = await purchaseRepo.create({
			storeId: storeA.id,
			supplierId: supA.id,
			invoiceNumber: `BILL-A-${runId}`,
			grandTotal: 500,
			items: []
		} as any);

		const purB = await purchaseRepo.create({
			storeId: storeB.id,
			supplierId: supB.id,
			invoiceNumber: `BILL-B-${runId}`,
			grandTotal: 600,
			items: []
		} as any);

		const storeAPurchases = await purchaseRepo.getAll(100, 0, storeA.id);
		const storeBPurchases = await purchaseRepo.getAll(100, 0, storeB.id);

		expect(storeAPurchases.some((p) => p.id === purA.id)).toBe(true);
		expect(storeAPurchases.some((p) => p.id === purB.id)).toBe(false);

		expect(storeBPurchases.some((p) => p.id === purB.id)).toBe(true);
		expect(storeBPurchases.some((p) => p.id === purA.id)).toBe(false);
	});

	it('should strictly isolate payments between Store A and Store B', async () => {
		const payA = await paymentRepo.create({
			storeId: storeA.id,
			amount: 100,
			partyType: 'customer',
			partyId: 'walk-in',
			paymentMethod: 'cash'
		} as any);

		const payB = await paymentRepo.create({
			storeId: storeB.id,
			amount: 200,
			partyType: 'customer',
			partyId: 'walk-in',
			paymentMethod: 'upi'
		} as any);

		const storeAPayments = await paymentRepo.getAll(storeA.id);
		const storeBPayments = await paymentRepo.getAll(storeB.id);

		expect(storeAPayments.some((p) => p.id === payA.id)).toBe(true);
		expect(storeAPayments.some((p) => p.id === payB.id)).toBe(false);

		expect(storeBPayments.some((p) => p.id === payB.id)).toBe(true);
		expect(storeBPayments.some((p) => p.id === payA.id)).toBe(false);
	});

	it('should enforce TENANT_REQUIRED error when storeId is missing in multi-tenant environment', async () => {
		await expect(
			productRepo.create({
				name: `Unscoped Product ${runId}`,
				mrp: 10
			} as any)
		).rejects.toThrow('TENANT_REQUIRED');

		await expect(
			customerRepo.create({
				name: `Unscoped Customer ${runId}`
			} as any)
		).rejects.toThrow('TENANT_REQUIRED');

		await expect(
			supplierRepo.create({
				name: `Unscoped Supplier ${runId}`
			} as any)
		).rejects.toThrow('TENANT_REQUIRED');

		await expect(
			saleRepo.create({
				invoiceNumber: `INV-UNSCOPED-${runId}`,
				items: []
			} as any)
		).rejects.toThrow('TENANT_REQUIRED');

		await expect(
			purchaseRepo.create({
				invoiceNumber: `BILL-UNSCOPED-${runId}`,
				items: []
			} as any)
		).rejects.toThrow('TENANT_REQUIRED');

		await expect(
			paymentRepo.create({
				amount: 50
			} as any)
		).rejects.toThrow('TENANT_REQUIRED');
	});
});
