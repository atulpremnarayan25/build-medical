import type { BatchRepository } from '$lib/repositories/batchRepository.js';
import type { Batch, BatchStatus, CreateBatchInput } from '$lib/types/index.js';
import { batchesTable, productsTable, suppliersTable } from '$lib/server/db/schema.js';
import { eq, and, asc, gt, lte, sql } from 'drizzle-orm';
import { mapToBatch } from '../db/mappers.js';
import { v4 as uuidv4 } from 'uuid';
import { db as pgDb } from '../db/index.js';
import { logSyncOutbox } from '../db/sync/outbox.js';

function localTodayIso(): string {
	const d = new Date();
	const mm = String(d.getMonth() + 1).padStart(2, '0');
	const dd = String(d.getDate()).padStart(2, '0');
	return `${d.getFullYear()}-${mm}-${dd}`;
}

function computeBatchStatus(expiryDate: string, quantityRemaining: number): BatchStatus {
	if (quantityRemaining <= 0) return 'out-of-stock';
	const today = localTodayIso();
	if (expiryDate <= today) return 'expired';
	const ninetyDaysOut = new Date();
	ninetyDaysOut.setDate(ninetyDaysOut.getDate() + 90);
	const mm = String(ninetyDaysOut.getMonth() + 1).padStart(2, '0');
	const dd = String(ninetyDaysOut.getDate()).padStart(2, '0');
	const ninetyDaysIso = `${ninetyDaysOut.getFullYear()}-${mm}-${dd}`;
	if (expiryDate <= ninetyDaysIso) return 'expiring-soon';
	return 'healthy';
}

export class DbBatchRepository implements BatchRepository {
	private _db;

	constructor(database: any) {
		this._db = database;
	}

	private _baseSelect() {
		return this._db
			.select({
				id: batchesTable.id,
				storeId: productsTable.storeId,
				productId: batchesTable.productId,
				productName: productsTable.name,
				batchNo: batchesTable.batchNo,
				expiryDate: batchesTable.expiryDate,
				mrp: batchesTable.mrp,
				purchasePrice: batchesTable.purchasePrice,
				quantityReceived: batchesTable.quantityReceived,
				quantityRemaining: batchesTable.quantityRemaining,
				supplierId: batchesTable.supplierId,
				supplierName: suppliersTable.name,
				purchaseId: batchesTable.purchaseId,
				createdAt: batchesTable.createdAt,
				baseUnitRetailPrice: sql<string | null>`(
					SELECT pu.retail_price FROM product_units pu
					WHERE pu.product_id = ${batchesTable.productId} AND pu.is_base_unit = true AND pu.is_deleted = false
					LIMIT 1
				)`
			})
			.from(batchesTable)
			.innerJoin(productsTable, eq(batchesTable.productId, productsTable.id))
			.leftJoin(suppliersTable, eq(batchesTable.supplierId, suppliersTable.id));
	}

	async getAll(storeId?: string): Promise<Batch[]> {
		const conditions = [eq(batchesTable.isDeleted, false)];
		if (storeId) conditions.push(eq(productsTable.storeId, storeId));

		const rows = await this._baseSelect()
			.where(and(...conditions))
			.orderBy(asc(batchesTable.expiryDate));

		return rows.map((r: any) => ({
			...mapToBatch(r),
			status: computeBatchStatus(r.expiryDate, Number(r.quantityRemaining || 0))
		}));
	}

	async getById(id: string, storeId?: string): Promise<Batch | null> {
		const conditions = [eq(batchesTable.id, id), eq(batchesTable.isDeleted, false)];
		if (storeId) conditions.push(eq(productsTable.storeId, storeId));

		const rows = await this._baseSelect()
			.where(and(...conditions))
			.limit(1);

		if (rows.length === 0) return null;
		const r = rows[0];
		return {
			...mapToBatch(r),
			status: computeBatchStatus(r.expiryDate, Number(r.quantityRemaining || 0))
		};
	}

	async getByProductId(productId: string, storeId?: string): Promise<Batch[]> {
		const conditions = [eq(batchesTable.productId, productId), eq(batchesTable.isDeleted, false)];
		if (storeId) conditions.push(eq(productsTable.storeId, storeId));

		const rows = await this._baseSelect()
			.where(and(...conditions))
			.orderBy(asc(batchesTable.expiryDate), asc(batchesTable.id));

		return rows.map((r: any) => ({
			...mapToBatch(r),
			status: computeBatchStatus(r.expiryDate, Number(r.quantityRemaining || 0))
		}));
	}

	async create(input: CreateBatchInput & { storeId?: string }): Promise<Batch> {
		const id = uuidv4();
		const now = new Date();

		const prodConditions = [eq(productsTable.id, input.productId)];
		if (input.storeId) prodConditions.push(eq(productsTable.storeId, input.storeId));
		const [product] = await this._db
			.select({ id: productsTable.id, storeId: productsTable.storeId })
			.from(productsTable)
			.where(and(...prodConditions))
			.limit(1);
		if (!product) {
			throw new Error('Product not found or does not belong to this store');
		}

		if (input.supplierId) {
			const suppConditions = [eq(suppliersTable.id, input.supplierId)];
			if (input.storeId) suppConditions.push(eq(suppliersTable.storeId, input.storeId));
			const [supplier] = await this._db
				.select({ id: suppliersTable.id })
				.from(suppliersTable)
				.where(and(...suppConditions))
				.limit(1);
			if (!supplier) {
				throw new Error('Supplier not found or does not belong to this store');
			}
		}

		const values = {
			id,
			productId: input.productId,
			batchNo: input.batchNumber,
			expiryDate: input.expiryDate,
			mrp: String(input.mrp || 0),
			purchasePrice: String(input.purchaseRate || 0),
			quantityReceived: String(input.quantity || 0),
			quantityRemaining: String(input.quantity || 0),
			supplierId: input.supplierId || null,
			originNode: process.env.NODE_ID || 'store_server',
			createdAt: now,
			updatedAt: now
		};

		await pgDb.transaction(async (tx) => {
			await tx.insert(batchesTable).values(values as any);
			await logSyncOutbox(tx, 'batches', id, 'insert', values, product.storeId);
		});

		return this.getById(id, product.storeId) as Promise<Batch>;
	}

	async update(id: string, input: Partial<CreateBatchInput>, storeId?: string): Promise<Batch> {
		const existing = await this.getById(id, storeId);
		if (!existing) {
			throw new Error('Batch not found or does not belong to this store');
		}

		const updateData: any = {
			updatedAt: new Date(),
			syncVersion: sql`${batchesTable.syncVersion} + 1`
		};
		if (input.batchNumber !== undefined) updateData.batchNo = input.batchNumber;
		if (input.expiryDate !== undefined) updateData.expiryDate = input.expiryDate;
		if (input.mrp !== undefined) updateData.mrp = String(input.mrp);
		if (input.purchaseRate !== undefined) updateData.purchasePrice = String(input.purchaseRate);
		if (input.quantity !== undefined) {
			updateData.quantityRemaining = String(input.quantity);
		}

		await pgDb.transaction(async (tx) => {
			await tx.update(batchesTable).set(updateData).where(eq(batchesTable.id, id));
			const updated = await tx.select().from(batchesTable).where(eq(batchesTable.id, id)).limit(1);
			if (updated.length > 0) {
				await logSyncOutbox(tx, 'batches', id, 'update', updated[0], (existing as any).storeId);
			}
		});

		return this.getById(id, storeId) as Promise<Batch>;
	}

	async updateQuantity(id: string, quantity: number, storeId?: string): Promise<Batch> {
		const existing = await this.getById(id, storeId);
		if (!existing) {
			throw new Error('Batch not found or does not belong to this store');
		}
		await pgDb.transaction(async (tx) => {
			await tx
				.update(batchesTable)
				.set({
					quantityRemaining: String(quantity),
					syncVersion: sql`${batchesTable.syncVersion} + 1`,
					updatedAt: new Date()
				})
				.where(eq(batchesTable.id, id));
			const updated = await tx.select().from(batchesTable).where(eq(batchesTable.id, id)).limit(1);
			if (updated.length > 0) {
				await logSyncOutbox(tx, 'batches', id, 'update', updated[0], (existing as any).storeId);
			}
		});
		return this.getById(id, storeId) as Promise<Batch>;
	}

	async delete(id: string, storeId?: string): Promise<void> {
		const existing = await this.getById(id, storeId);
		if (!existing) return;

		await pgDb.transaction(async (tx) => {
			const [updated] = await tx
				.update(batchesTable)
				.set({
					isDeleted: true,
					syncVersion: sql`${batchesTable.syncVersion} + 1`,
					updatedAt: new Date()
				})
				.where(eq(batchesTable.id, id))
				.returning();
			if (updated) {
				await logSyncOutbox(tx, 'batches', id, 'delete', updated, (existing as any).storeId);
			}
		});
	}

	async getExpiring(days: number, storeId?: string): Promise<Batch[]> {
		const safeDays = Number.isFinite(days) && days > 0 ? Math.min(Math.floor(days), 3650) : 90;
		const targetDate = new Date();
		targetDate.setDate(targetDate.getDate() + safeDays);
		const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
		const dd = String(targetDate.getDate()).padStart(2, '0');
		const targetIso = `${targetDate.getFullYear()}-${mm}-${dd}`;
		const todayIso = localTodayIso();

		const conditions = [
			eq(batchesTable.isDeleted, false),
			gt(batchesTable.expiryDate, todayIso),
			lte(batchesTable.expiryDate, targetIso),
			gt(batchesTable.quantityRemaining, '0')
		];
		if (storeId) conditions.push(eq(productsTable.storeId, storeId));

		const rows = await this._baseSelect()
			.where(and(...conditions))
			.orderBy(asc(batchesTable.expiryDate));

		return rows.map((r: any) => ({
			...mapToBatch(r),
			status: computeBatchStatus(r.expiryDate, Number(r.quantityRemaining || 0))
		}));
	}

	async getExpired(storeId?: string): Promise<Batch[]> {
		const todayIso = localTodayIso();
		const conditions = [
			eq(batchesTable.isDeleted, false),
			lte(batchesTable.expiryDate, todayIso),
			gt(batchesTable.quantityRemaining, '0')
		];
		if (storeId) conditions.push(eq(productsTable.storeId, storeId));

		const rows = await this._baseSelect()
			.where(and(...conditions))
			.orderBy(asc(batchesTable.expiryDate));

		return rows.map((r: any) => ({
			...mapToBatch(r),
			status: computeBatchStatus(r.expiryDate, Number(r.quantityRemaining || 0))
		}));
	}

	async getLowStock(threshold: number, storeId?: string): Promise<Batch[]> {
		const safeThreshold =
			Number.isFinite(threshold) && threshold >= 0
				? Math.min(Math.floor(threshold), 1_000_000)
				: 10;
		const conditions = [
			eq(batchesTable.isDeleted, false),
			lte(batchesTable.quantityRemaining, String(safeThreshold)),
			gt(batchesTable.quantityRemaining, '0')
		];
		if (storeId) conditions.push(eq(productsTable.storeId, storeId));

		const rows = await this._baseSelect()
			.where(and(...conditions))
			.orderBy(asc(batchesTable.quantityRemaining));

		return rows.map((r: any) => ({
			...mapToBatch(r),
			status: computeBatchStatus(r.expiryDate, Number(r.quantityRemaining || 0))
		}));
	}
}
