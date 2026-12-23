import type { PaymentRepository } from '$lib/repositories/paymentRepository.js';
import type { Payment, CreatePaymentInput } from '$lib/types/index.js';
import { paymentsTable, storesTable, usersTable } from '$lib/server/db/schema.js';
import { eq, desc, and, gte, lte, or } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db as pgDb } from '$lib/server/db/index.js';
import { logSyncOutbox } from '$lib/server/db/sync/outbox.js';

export class DbPaymentRepository implements PaymentRepository {
	private _db;

	constructor(database: any) {
		this._db = database;
	}

	private _mapPayment(r: any): Payment {
		return {
			id: r.id,
			storeId: r.storeId,
			type: r.direction === 'customer_payment' ? 'received' : 'made',
			partyId: r.customerId || r.supplierId || '',
			partyName: '',
			partyType: r.direction === 'customer_payment' ? 'customer' : 'supplier',
			invoiceId: r.relatedSaleId || r.relatedPurchaseId || undefined,
			relatedSaleId: r.relatedSaleId || undefined,
			relatedPurchaseId: r.relatedPurchaseId || undefined,
			amount: Number(r.amount || 0),
			paymentMethod: r.method || 'cash',
			reference: r.notes || undefined,
			date: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
			notes: r.notes || undefined,
			createdBy: r.createdBy || '',
			createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString()
		};
	}

	async getAll(storeId?: string): Promise<Payment[]> {
		const conditions = [];
		if (storeId) {
			conditions.push(eq(paymentsTable.storeId, storeId));
		}
		const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

		const rows = await this._db
			.select()
			.from(paymentsTable)
			.where(whereClause)
			.orderBy(desc(paymentsTable.createdAt));
		return rows.map((r: any) => this._mapPayment(r));
	}

	async getById(id: string, storeId?: string): Promise<Payment | null> {
		const conditions = [eq(paymentsTable.id, id)];
		if (storeId) {
			conditions.push(eq(paymentsTable.storeId, storeId));
		}

		const rows = await this._db
			.select()
			.from(paymentsTable)
			.where(and(...conditions))
			.limit(1);
		if (rows.length === 0) return null;
		return this._mapPayment(rows[0]);
	}

	async getByPartyId(partyId: string, storeId?: string): Promise<Payment[]> {
		const conditions = [
			or(eq(paymentsTable.customerId, partyId), eq(paymentsTable.supplierId, partyId))!
		];
		if (storeId) {
			conditions.push(eq(paymentsTable.storeId, storeId));
		}

		const rows = await this._db
			.select()
			.from(paymentsTable)
			.where(and(...conditions))
			.orderBy(desc(paymentsTable.createdAt));
		return rows.map((r: any) => this._mapPayment(r));
	}

	async getByDateRange(from: string, to: string, storeId?: string): Promise<Payment[]> {
		const conditions = [
			gte(paymentsTable.createdAt, new Date(from)),
			lte(paymentsTable.createdAt, new Date(to))
		];
		if (storeId) {
			conditions.push(eq(paymentsTable.storeId, storeId));
		}

		const rows = await this._db
			.select()
			.from(paymentsTable)
			.where(and(...conditions))
			.orderBy(desc(paymentsTable.createdAt));
		return rows.map((r: any) => this._mapPayment(r));
	}

	async create(input: CreatePaymentInput): Promise<Payment> {
		const id = uuidv4();
		const now = new Date();

		const _input = input as any;

		// Correctly determine direction: customer payment receipt vs supplier disbursement
		const isCustomer =
			_input.partyType === 'customer' ||
			_input.type === 'received' ||
			_input.type === 'in' ||
			Boolean(_input.customerId);

		const direction = isCustomer ? 'customer_payment' : 'supplier_payment';
		const rawCust = _input.partyId || _input.customerId || null;
		const customerId = isCustomer && rawCust && rawCust !== 'walk-in' ? rawCust : null;
		const rawSup = _input.partyId || _input.supplierId || null;
		const supplierId = !isCustomer && rawSup && rawSup !== 'walk-in' ? rawSup : null;

		// Resolve valid storeId
		let storeId = _input.storeId;
		if (!storeId || storeId === '00000000-0000-0000-0000-000000000000') {
			const stores = await this._db.select({ id: storesTable.id }).from(storesTable).limit(2);
			if (stores.length === 1) {
				storeId = stores[0].id;
			} else {
				throw new Error('TENANT_REQUIRED: storeId must be provided in multi-tenant environments');
			}
		}

		// Resolve valid createdBy
		let createdBy = _input.createdBy;
		if (!createdBy || createdBy === '00000000-0000-0000-0000-000000000000') {
			const [firstUser] = await this._db.select({ id: usersTable.id }).from(usersTable).limit(1);
			createdBy = firstUser?.id || null;
		}

		const method = (_input.paymentMethod || _input.method || 'cash').toLowerCase();
		const notes = _input.notes || _input.reference || _input.referenceNumber || null;
		const relatedSaleId = isCustomer ? _input.relatedSaleId || _input.invoiceId || null : null;
		const relatedPurchaseId = !isCustomer
			? _input.relatedPurchaseId || _input.invoiceId || null
			: null;

		const values = {
			id,
			storeId,
			direction,
			customerId,
			supplierId,
			amount: String(_input.amount || 0),
			method,
			relatedSaleId,
			relatedPurchaseId,
			notes,
			createdBy,
			createdAt: now
		};

		await pgDb.transaction(async (tx) => {
			await tx.insert(paymentsTable).values(values as any);
			await logSyncOutbox(tx, 'payments', id, 'insert', values);
		});

		return this.getById(id) as Promise<Payment>;
	}
}
