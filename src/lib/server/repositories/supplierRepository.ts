import type { SupplierRepository } from '$lib/repositories/supplierRepository.js';
import type { Supplier, CreateSupplierInput } from '$lib/types/index.js';
import { suppliersTable, storesTable } from '../db/schema.js';
import { eq, and, ilike, or, sql } from 'drizzle-orm';
import { mapToSupplier } from '../db/mappers.js';
import { v4 as uuidv4 } from 'uuid';
import { db as pgDb } from '../db/index.js';
import { logSyncOutbox } from '../db/sync/outbox.js';

export class DbSupplierRepository implements SupplierRepository {
	private _db;

	constructor(database: any) {
		this._db = database;
	}

	private _balanceSql() {
		return sql<string>`(
			COALESCE(CAST(suppliers.opening_balance AS NUMERIC), 0)
			+ COALESCE((SELECT SUM(CAST(total_amount AS NUMERIC)) FROM purchases WHERE purchases.supplier_id = suppliers.id AND purchases.status != 'cancelled'), 0)
			- COALESCE((SELECT SUM(CAST(amount AS NUMERIC)) FROM payments WHERE payments.supplier_id = suppliers.id AND payments.direction = 'supplier_payment'), 0)
			- COALESCE((
				SELECT SUM(CAST(ri.line_amount AS NUMERIC))
				FROM returns r
				JOIN return_items ri ON r.id = ri.return_id
				LEFT JOIN purchases p ON r.original_purchase_id = p.id
				WHERE COALESCE(r.supplier_id, p.supplier_id) = suppliers.id
					AND r.return_type = 'purchase_return'
					AND (p.id IS NULL OR p.status != 'cancelled')
			), 0)
		)`;
	}

	private _selectFields() {
		return {
			id: suppliersTable.id,
			storeId: suppliersTable.storeId,
			name: suppliersTable.name,
			code: suppliersTable.code,
			contactPhone: suppliersTable.contactPhone,
			telephone: suppliersTable.telephone,
			address: suppliersTable.address,
			city: suppliersTable.city,
			pinCode: suppliersTable.pinCode,
			gstin: suppliersTable.gstin,
			stateCode: suppliersTable.stateCode,
			stateName: suppliersTable.stateName,
			panNo: suppliersTable.panNo,
			drugLicenseNo1: suppliersTable.drugLicenseNo1,
			drugLicenseNo2: suppliersTable.drugLicenseNo2,
			drugLicenseExpiry: suppliersTable.drugLicenseExpiry,
			fssaiLicenseNo: suppliersTable.fssaiLicenseNo,
			tdsApplicable: suppliersTable.tdsApplicable,
			creditDays: suppliersTable.creditDays,
			openingBalance: suppliersTable.openingBalance,
			contactPerson: suppliersTable.contactPerson,
			remarks: suppliersTable.remarks,
			isActive: suppliersTable.isActive,
			isDeleted: suppliersTable.isDeleted,
			createdAt: suppliersTable.createdAt,
			updatedAt: suppliersTable.updatedAt,
			outstandingBalance: this._balanceSql()
		};
	}

	async getAll(storeId?: string): Promise<Supplier[]> {
		const conditions = [eq(suppliersTable.isActive, true), eq(suppliersTable.isDeleted, false)];
		if (storeId) {
			conditions.push(eq(suppliersTable.storeId, storeId));
		}

		const rows = await this._db
			.select(this._selectFields())
			.from(suppliersTable)
			.where(and(...conditions));

		return rows.map((r: any) => ({
			...mapToSupplier(r),
			outstandingBalance: Number(r.outstandingBalance || 0)
		}));
	}

	async getById(id: string, storeId?: string): Promise<Supplier | null> {
		const conditions = [eq(suppliersTable.id, id), eq(suppliersTable.isDeleted, false)];
		if (storeId) {
			conditions.push(eq(suppliersTable.storeId, storeId));
		}

		const rows = await this._db
			.select(this._selectFields())
			.from(suppliersTable)
			.where(and(...conditions))
			.limit(1);

		if (rows.length === 0) return null;
		return {
			...mapToSupplier(rows[0]),
			outstandingBalance: Number(rows[0].outstandingBalance || 0)
		};
	}

	async create(input: CreateSupplierInput): Promise<Supplier> {
		const id = uuidv4();
		const now = new Date();
		let storeId = (input as any).storeId;
		if (!storeId || storeId === '00000000-0000-0000-0000-000000000000') {
			const stores = await this._db.select({ id: storesTable.id }).from(storesTable).limit(2);
			if (stores.length === 1) {
				storeId = stores[0].id;
			} else {
				throw new Error('TENANT_REQUIRED: storeId must be provided in multi-tenant environments');
			}
		}

		const values = {
			id,
			storeId,
			name: input.name,
			code: input.code || null,
			contactPhone: input.phone || null,
			telephone: input.telephone || null,
			address: input.address || null,
			city: input.city || null,
			pinCode: input.pinCode || null,
			gstin: input.gstin || null,
			stateCode: input.stateCode || null,
			stateName: input.stateName || null,
			panNo: input.panNo || null,
			drugLicenseNo1: input.drugLicenseNo1 || null,
			drugLicenseNo2: input.drugLicenseNo2 || null,
			drugLicenseExpiry: input.drugLicenseExpiry || null,
			fssaiLicenseNo: input.fssaiLicenseNo || null,
			tdsApplicable: input.tdsApplicable ?? false,
			creditDays: input.creditDays !== undefined ? input.creditDays : 21,
			openingBalance: input.openingBalance !== undefined ? String(input.openingBalance) : '0',
			contactPerson: input.contactPerson || null,
			remarks: input.remarks || null,
			outstandingBalance: '0',
			isActive: input.active !== undefined ? input.active : true,
			createdAt: now,
			updatedAt: now
		};

		await pgDb.transaction(async (tx) => {
			await tx.insert(suppliersTable).values(values as any);
			await logSyncOutbox(tx, 'suppliers', id, 'insert', values);
		});

		return this.getById(id) as Promise<Supplier>;
	}

	async update(id: string, input: Partial<CreateSupplierInput>): Promise<Supplier> {
		const updateData: any = { updatedAt: new Date() };
		if (input.name !== undefined) updateData.name = input.name;
		if (input.code !== undefined) updateData.code = input.code;
		if (input.phone !== undefined) updateData.contactPhone = input.phone;
		if (input.telephone !== undefined) updateData.telephone = input.telephone;
		if (input.address !== undefined) updateData.address = input.address;
		if (input.city !== undefined) updateData.city = input.city;
		if (input.pinCode !== undefined) updateData.pinCode = input.pinCode;
		if (input.gstin !== undefined) updateData.gstin = input.gstin;
		if (input.stateCode !== undefined) updateData.stateCode = input.stateCode;
		if (input.stateName !== undefined) updateData.stateName = input.stateName;
		if (input.panNo !== undefined) updateData.panNo = input.panNo;
		if (input.drugLicenseNo1 !== undefined) updateData.drugLicenseNo1 = input.drugLicenseNo1;
		if (input.drugLicenseNo2 !== undefined) updateData.drugLicenseNo2 = input.drugLicenseNo2;
		if (input.drugLicenseExpiry !== undefined)
			updateData.drugLicenseExpiry = input.drugLicenseExpiry;
		if (input.fssaiLicenseNo !== undefined) updateData.fssaiLicenseNo = input.fssaiLicenseNo;
		if (input.tdsApplicable !== undefined) updateData.tdsApplicable = input.tdsApplicable;
		if (input.creditDays !== undefined) updateData.creditDays = input.creditDays;
		if (input.openingBalance !== undefined)
			updateData.openingBalance = String(input.openingBalance);
		if (input.contactPerson !== undefined) updateData.contactPerson = input.contactPerson;
		if (input.remarks !== undefined) updateData.remarks = input.remarks;
		if (input.active !== undefined) updateData.isActive = input.active;

		await pgDb.transaction(async (tx) => {
			await tx.update(suppliersTable).set(updateData).where(eq(suppliersTable.id, id));

			const updated = await tx
				.select()
				.from(suppliersTable)
				.where(eq(suppliersTable.id, id))
				.limit(1);
			if (updated.length > 0) {
				await logSyncOutbox(tx, 'suppliers', id, 'update', updated[0]);
			}
		});

		return this.getById(id) as Promise<Supplier>;
	}

	async updateBalance(id: string, newBalance: number): Promise<Supplier> {
		await pgDb.transaction(async (tx) => {
			await tx
				.update(suppliersTable)
				.set({
					outstandingBalance: String(newBalance),
					updatedAt: new Date()
				})
				.where(eq(suppliersTable.id, id));

			await logSyncOutbox(tx, 'suppliers', id, 'update', {
				id,
				outstandingBalance: String(newBalance)
			});
		});

		return this.getById(id) as Promise<Supplier>;
	}

	async delete(id: string): Promise<void> {
		const updateData = {
			isActive: false,
			updatedAt: new Date()
		} as any;

		await pgDb.transaction(async (tx) => {
			await tx.update(suppliersTable).set(updateData).where(eq(suppliersTable.id, id));

			const updated = await tx
				.select()
				.from(suppliersTable)
				.where(eq(suppliersTable.id, id))
				.limit(1);
			if (updated.length > 0) {
				await logSyncOutbox(tx, 'suppliers', id, 'update', updated[0]);
			}
		});
	}

	async search(query: string, storeId?: string): Promise<Supplier[]> {
		const search = `%${query}%`;
		const conditions = [
			eq(suppliersTable.isActive, true),
			eq(suppliersTable.isDeleted, false),
			or(
				ilike(suppliersTable.name, search),
				ilike(suppliersTable.contactPhone, search),
				ilike(suppliersTable.address, search),
				ilike(suppliersTable.gstin, search)
			)!
		];
		if (storeId) {
			conditions.push(eq(suppliersTable.storeId, storeId));
		}
		const rows = await this._db
			.select(this._selectFields())
			.from(suppliersTable)
			.where(and(...conditions));
		return rows.map((r: any) => ({
			...mapToSupplier(r),
			outstandingBalance: Number(r.outstandingBalance || 0)
		}));
	}
}
