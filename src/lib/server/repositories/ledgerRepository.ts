import type { LedgerRepository } from '$lib/repositories/ledgerRepository.js';
import type { LedgerEntry, CreateLedgerEntryInput } from '$lib/types/index.js';
import {
	salesTable,
	purchasesTable,
	paymentsTable,
	customersTable,
	suppliersTable,
	returnsTable,
	returnItemsTable
} from '../db/schema.js';
import { eq, ne, and, sql } from 'drizzle-orm';
import { toPaise, paiseToRupees } from '$lib/utils/money.js';

export class DbLedgerRepository implements LedgerRepository {
	private _db;

	constructor(database: any) {
		this._db = database;
	}

	async getAll(): Promise<LedgerEntry[]> {
		return [];
	}

	async getByPartyId(partyId: string, storeId?: string): Promise<LedgerEntry[]> {
		// 1. Resolve party identity (Customer vs Supplier)
		const custConds = [eq(customersTable.id, partyId)];
		if (storeId) custConds.push(eq(customersTable.storeId, storeId));
		const [customer] = await this._db
			.select()
			.from(customersTable)
			.where(and(...custConds))
			.limit(1);

		const suppConds = [eq(suppliersTable.id, partyId)];
		if (storeId) suppConds.push(eq(suppliersTable.storeId, storeId));
		const [supplier] = !customer
			? await this._db
					.select()
					.from(suppliersTable)
					.where(and(...suppConds))
					.limit(1)
			: [null];

		const entries: LedgerEntry[] = [];

		if (customer) {
			const partyName = customer.name;
			const openingBalPaise = toPaise(customer.openingBalance || 0);
			if (openingBalPaise !== 0) {
				const openDate = customer.createdAt
					? new Date(customer.createdAt).toISOString()
					: new Date(0).toISOString();
				entries.push({
					id: `opening-${customer.id}`,
					date: openDate,
					partyId,
					partyName,
					partyType: 'customer',
					type: 'opening-balance',
					reference: 'OPENING',
					particulars: 'Opening Balance',
					debit: openingBalPaise > 0 ? paiseToRupees(openingBalPaise) : 0,
					credit: openingBalPaise < 0 ? paiseToRupees(-openingBalPaise) : 0,
					balance: 0,
					createdAt: openDate
				});
			}

			// Invoices (Dr: Sale debt increases)
			const rawSales = await this._db
				.select()
				.from(salesTable)
				.where(and(eq(salesTable.customerId, partyId), ne(salesTable.status, 'cancelled')));

			for (const sale of rawSales) {
				const dateStr = sale.createdAt
					? new Date(sale.createdAt).toISOString()
					: new Date().toISOString();
				entries.push({
					id: sale.id,
					date: dateStr,
					partyId,
					partyName,
					partyType: 'customer',
					type: 'sale',
					reference: sale.invoiceNumber,
					particulars: `Sales Invoice #${sale.invoiceNumber}`,
					debit: Number(sale.totalAmount || 0),
					credit: 0,
					balance: 0,
					createdAt: dateStr
				});
			}

			// Payment Receipts (Cr: Customer payment reduces debt)
			const rawPayments = await this._db
				.select()
				.from(paymentsTable)
				.where(
					and(
						eq(paymentsTable.customerId, partyId),
						eq(paymentsTable.direction, 'customer_payment')
					)
				);

			for (const payment of rawPayments) {
				const dateStr = payment.createdAt
					? new Date(payment.createdAt).toISOString()
					: new Date().toISOString();
				const methodStr = (payment.method || 'cash').toUpperCase();
				entries.push({
					id: payment.id,
					date: dateStr,
					partyId,
					partyName,
					partyType: 'customer',
					type: 'payment-received',
					reference: payment.notes || `RCP-${payment.id.slice(0, 8).toUpperCase()}`,
					particulars: `Payment Receipt via ${methodStr}${payment.notes ? ' (' + payment.notes + ')' : ''}`,
					debit: 0,
					credit: Number(payment.amount || 0),
					balance: 0,
					createdAt: dateStr
				});
			}

			// Sales Returns (Cr: Sales return credit reduces debt)
			const rawReturns = await this._db
				.select({
					id: returnsTable.id,
					createdAt: returnsTable.createdAt,
					reason: returnsTable.reason,
					invoiceNumber: salesTable.invoiceNumber,
					totalAmount: sql<string>`COALESCE(SUM(CAST(${returnItemsTable.lineAmount} AS NUMERIC)), 0)`
				})
				.from(returnsTable)
				.innerJoin(salesTable, eq(returnsTable.originalSaleId, salesTable.id))
				.leftJoin(returnItemsTable, eq(returnsTable.id, returnItemsTable.returnId))
				.where(
					and(
						eq(salesTable.customerId, partyId),
						eq(returnsTable.returnType, 'sales_return'),
						ne(salesTable.status, 'cancelled')
					)
				)
				.groupBy(
					returnsTable.id,
					returnsTable.createdAt,
					returnsTable.reason,
					salesTable.invoiceNumber
				);

			for (const rtn of rawReturns) {
				const dateStr = rtn.createdAt
					? new Date(rtn.createdAt).toISOString()
					: new Date().toISOString();
				entries.push({
					id: rtn.id,
					date: dateStr,
					partyId,
					partyName,
					partyType: 'customer',
					type: 'sales-return',
					reference: `RET-${rtn.id.slice(0, 8).toUpperCase()}`,
					particulars: `Sales Return - Inv #${rtn.invoiceNumber || 'Direct'} (${rtn.reason || 'Goods Return'})`,
					debit: 0,
					credit: Number(rtn.totalAmount || 0),
					balance: 0,
					createdAt: dateStr
				});
			}
		} else if (supplier) {
			const partyName = supplier.name;
			const openingBalPaise = toPaise(supplier.openingBalance || 0);
			if (openingBalPaise !== 0) {
				const openDate = supplier.createdAt
					? new Date(supplier.createdAt).toISOString()
					: new Date(0).toISOString();
				entries.push({
					id: `opening-${supplier.id}`,
					date: openDate,
					partyId,
					partyName,
					partyType: 'supplier',
					type: 'opening-balance',
					reference: 'OPENING',
					particulars: 'Opening Balance',
					debit: openingBalPaise < 0 ? paiseToRupees(-openingBalPaise) : 0,
					credit: openingBalPaise > 0 ? paiseToRupees(openingBalPaise) : 0,
					balance: 0,
					createdAt: openDate
				});
			}

			// Inward Purchases (Cr: Supplier payable increases)
			const rawPurchases = await this._db
				.select()
				.from(purchasesTable)
				.where(and(eq(purchasesTable.supplierId, partyId), ne(purchasesTable.status, 'cancelled')));

			for (const purchase of rawPurchases) {
				const dateStr = purchase.createdAt
					? new Date(purchase.createdAt).toISOString()
					: new Date().toISOString();
				const ref = purchase.supplierInvoiceRef || purchase.invoiceNumber;
				entries.push({
					id: purchase.id,
					date: dateStr,
					partyId,
					partyName,
					partyType: 'supplier',
					type: 'purchase',
					reference: ref,
					particulars: `Purchase Inward Bill #${ref}`,
					debit: 0,
					credit: Number(purchase.totalAmount || 0),
					balance: 0,
					createdAt: dateStr
				});
			}

			// Payment Disbursements (Dr: Outflow payment reduces payable debt)
			const rawPayments = await this._db
				.select()
				.from(paymentsTable)
				.where(
					and(
						eq(paymentsTable.supplierId, partyId),
						eq(paymentsTable.direction, 'supplier_payment')
					)
				);

			for (const payment of rawPayments) {
				const dateStr = payment.createdAt
					? new Date(payment.createdAt).toISOString()
					: new Date().toISOString();
				const methodStr = (payment.method || 'bank').toUpperCase();
				entries.push({
					id: payment.id,
					date: dateStr,
					partyId,
					partyName,
					partyType: 'supplier',
					type: 'payment-made',
					reference: payment.notes || `DISB-${payment.id.slice(0, 8).toUpperCase()}`,
					particulars: `Payment Made via ${methodStr}${payment.notes ? ' (' + payment.notes + ')' : ''}`,
					debit: Number(payment.amount || 0),
					credit: 0,
					balance: 0,
					createdAt: dateStr
				});
			}

			// Purchase Returns (Dr: Returned goods reduce vendor payable debt — includes unlinked opening-stock debit notes)
			const rawReturns = await this._db
				.select({
					id: returnsTable.id,
					createdAt: returnsTable.createdAt,
					reason: returnsTable.reason,
					invoiceNumber: purchasesTable.supplierInvoiceRef,
					totalAmount: sql<string>`COALESCE(SUM(CAST(${returnItemsTable.lineAmount} AS NUMERIC)), 0)`
				})
				.from(returnsTable)
				.leftJoin(purchasesTable, eq(returnsTable.originalPurchaseId, purchasesTable.id))
				.leftJoin(returnItemsTable, eq(returnsTable.id, returnItemsTable.returnId))
				.where(
					and(
						eq(returnsTable.returnType, 'purchase_return'),
						sql`COALESCE(${returnsTable.supplierId}, ${purchasesTable.supplierId}) = ${partyId}`,
						sql`(${purchasesTable.id} IS NULL OR ${purchasesTable.status} != 'cancelled')`
					)
				)
				.groupBy(
					returnsTable.id,
					returnsTable.createdAt,
					returnsTable.reason,
					purchasesTable.supplierInvoiceRef
				);

			for (const rtn of rawReturns) {
				const dateStr = rtn.createdAt
					? new Date(rtn.createdAt).toISOString()
					: new Date().toISOString();
				entries.push({
					id: rtn.id,
					date: dateStr,
					partyId,
					partyName,
					partyType: 'supplier',
					type: 'purchase-return',
					reference: `RET-${rtn.id.slice(0, 8).toUpperCase()}`,
					particulars: `Purchase Return - Bill #${rtn.invoiceNumber || 'Direct'} (${rtn.reason || 'Goods Return'})`,
					debit: Number(rtn.totalAmount || 0),
					credit: 0,
					balance: 0,
					createdAt: dateStr
				});
			}
		}

		// Sort in chronological order (oldest first) to compute running balance in integer paise
		entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

		let runningPaise = 0;
		for (const entry of entries) {
			const debitPaise = toPaise(entry.debit || 0);
			const creditPaise = toPaise(entry.credit || 0);
			if (entry.partyType === 'customer') {
				runningPaise += debitPaise - creditPaise;
			} else {
				runningPaise += creditPaise - debitPaise;
			}
			entry.balance = paiseToRupees(runningPaise);
		}

		return entries;
	}

	async getByDateRange(from: string, to: string): Promise<LedgerEntry[]> {
		return [];
	}

	async create(input: CreateLedgerEntryInput): Promise<LedgerEntry> {
		return {
			...input,
			id: `ledger-${Date.now()}`,
			createdAt: new Date().toISOString()
		} as LedgerEntry;
	}
}
