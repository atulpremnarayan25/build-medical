import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	productsTable,
	batchesTable,
	customersTable,
	suppliersTable,
	salesTable,
	purchasesTable
} from '$lib/server/db/schema.js';
import { asc, eq, and, or, desc, sql } from 'drizzle-orm';
import type { RequestEvent } from './$types.js';

export type GlobalSearchCategory =
	'Product' | 'Batch' | 'Customer' | 'Supplier' | 'Sale' | 'Purchase';

export interface GlobalSearchResultItem {
	type: GlobalSearchCategory;
	id: string;
	title: string;
	subtitle: string;
	href: string;
}

const VALID_TYPES = new Set<GlobalSearchCategory>([
	'Product',
	'Batch',
	'Customer',
	'Supplier',
	'Sale',
	'Purchase'
]);

function escapeLikePattern(raw: string): string {
	return raw.replace(/[\\%_]/g, '\\$&');
}

export async function GET({ url, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		const emptyGroups = {
			products: [] as GlobalSearchResultItem[],
			batches: [] as GlobalSearchResultItem[],
			customers: [] as GlobalSearchResultItem[],
			suppliers: [] as GlobalSearchResultItem[],
			sales: [] as GlobalSearchResultItem[],
			purchases: [] as GlobalSearchResultItem[]
		};

		const rawQuery = (url.searchParams.get('q') || url.searchParams.get('query') || '').trim();
		const query = rawQuery.slice(0, 100);
		if (query.length < 2) {
			return jsonResponse({ items: [], groups: emptyGroups });
		}

		// Fail-closed tenant resolution
		let storeId = locals.user.storeId;
		if (!storeId) {
			const stores = await db.select({ id: storesTable.id }).from(storesTable).limit(2);
			if (stores.length > 1) {
				return errorResponse('FORBIDDEN', 'Store tenant context is required', 403);
			}
			if (stores.length === 0) {
				return jsonResponse({ items: [], groups: emptyGroups });
			}
			storeId = stores[0].id;
		}

		const requestedTypeParam = url.searchParams.get('type');
		const requestedType =
			requestedTypeParam && VALID_TYPES.has(requestedTypeParam as GlobalSearchCategory)
				? (requestedTypeParam as GlobalSearchCategory)
				: null;

		const defaultLimit = requestedType ? 15 : 5;
		const parsedLimit = Number(url.searchParams.get('limit'));
		const perEntityLimit =
			Number.isInteger(parsedLimit) && parsedLimit >= 1 && parsedLimit <= 25
				? parsedLimit
				: defaultLimit;

		const escaped = escapeLikePattern(query);
		const searchPattern = `%${escaped}%`;
		const prefixPattern = `${escaped}%`;

		const shouldQuery = (cat: GlobalSearchCategory) => !requestedType || requestedType === cat;

		const [products, batches, customers, suppliers, sales, purchases] = await Promise.all([
			shouldQuery('Product')
				? db
						.select({
							id: productsTable.id,
							name: productsTable.name,
							genericName: productsTable.genericName,
							manufacturer: productsTable.manufacturer
						})
						.from(productsTable)
						.where(
							and(
								eq(productsTable.storeId, storeId),
								eq(productsTable.isActive, true),
								eq(productsTable.isDeleted, false),
								or(
									sql`${productsTable.name} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${productsTable.genericName} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${productsTable.manufacturer} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${productsTable.barcode} ILIKE ${searchPattern} ESCAPE '\\'`
								)!
							)
						)
						.orderBy(
							sql`CASE WHEN ${productsTable.name} ILIKE ${prefixPattern} ESCAPE '\\' THEN 0 ELSE 1 END`,
							asc(productsTable.name)
						)
						.limit(perEntityLimit)
				: Promise.resolve([]),

			shouldQuery('Batch')
				? db
						.select({
							id: batchesTable.id,
							batchNo: batchesTable.batchNo,
							expiryDate: batchesTable.expiryDate,
							quantityRemaining: batchesTable.quantityRemaining,
							productName: productsTable.name
						})
						.from(batchesTable)
						.innerJoin(productsTable, eq(batchesTable.productId, productsTable.id))
						.where(
							and(
								eq(productsTable.storeId, storeId),
								eq(productsTable.isDeleted, false),
								eq(batchesTable.isDeleted, false),
								sql`${batchesTable.batchNo} ILIKE ${searchPattern} ESCAPE '\\'`
							)
						)
						.orderBy(
							sql`CASE WHEN ${batchesTable.batchNo} ILIKE ${prefixPattern} ESCAPE '\\' THEN 0 ELSE 1 END`,
							asc(batchesTable.expiryDate)
						)
						.limit(perEntityLimit)
				: Promise.resolve([]),

			shouldQuery('Customer')
				? db
						.select({
							id: customersTable.id,
							name: customersTable.name,
							phone: customersTable.contactPhone,
							code: customersTable.code
						})
						.from(customersTable)
						.where(
							and(
								eq(customersTable.storeId, storeId),
								eq(customersTable.isActive, true),
								eq(customersTable.isDeleted, false),
								or(
									sql`${customersTable.name} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${customersTable.code} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${customersTable.gstin} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${customersTable.contactPhone} ILIKE ${searchPattern} ESCAPE '\\'`
								)!
							)
						)
						.orderBy(
							sql`CASE WHEN ${customersTable.name} ILIKE ${prefixPattern} ESCAPE '\\' THEN 0 ELSE 1 END`,
							asc(customersTable.name)
						)
						.limit(perEntityLimit)
				: Promise.resolve([]),

			shouldQuery('Supplier')
				? db
						.select({
							id: suppliersTable.id,
							name: suppliersTable.name,
							phone: suppliersTable.contactPhone,
							code: suppliersTable.code
						})
						.from(suppliersTable)
						.where(
							and(
								eq(suppliersTable.storeId, storeId),
								eq(suppliersTable.isActive, true),
								eq(suppliersTable.isDeleted, false),
								or(
									sql`${suppliersTable.name} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${suppliersTable.code} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${suppliersTable.gstin} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${suppliersTable.contactPhone} ILIKE ${searchPattern} ESCAPE '\\'`
								)!
							)
						)
						.orderBy(
							sql`CASE WHEN ${suppliersTable.name} ILIKE ${prefixPattern} ESCAPE '\\' THEN 0 ELSE 1 END`,
							asc(suppliersTable.name)
						)
						.limit(perEntityLimit)
				: Promise.resolve([]),

			shouldQuery('Sale')
				? db
						.select({
							id: salesTable.id,
							invoiceNumber: salesTable.invoiceNumber,
							status: salesTable.status,
							customerName: customersTable.name
						})
						.from(salesTable)
						.leftJoin(
							customersTable,
							and(eq(salesTable.customerId, customersTable.id), eq(customersTable.isDeleted, false))
						)
						.where(
							and(
								eq(salesTable.storeId, storeId),
								eq(salesTable.isDeleted, false),
								or(
									sql`${salesTable.invoiceNumber} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${customersTable.name} ILIKE ${searchPattern} ESCAPE '\\'`
								)!
							)
						)
						.orderBy(desc(salesTable.createdAt))
						.limit(perEntityLimit)
				: Promise.resolve([]),

			shouldQuery('Purchase')
				? db
						.select({
							id: purchasesTable.id,
							invoiceNumber: purchasesTable.supplierInvoiceRef,
							status: purchasesTable.status,
							supplierName: suppliersTable.name
						})
						.from(purchasesTable)
						.leftJoin(
							suppliersTable,
							and(
								eq(purchasesTable.supplierId, suppliersTable.id),
								eq(suppliersTable.isDeleted, false)
							)
						)
						.where(
							and(
								eq(purchasesTable.storeId, storeId),
								eq(purchasesTable.isDeleted, false),
								or(
									sql`${purchasesTable.supplierInvoiceRef} ILIKE ${searchPattern} ESCAPE '\\'`,
									sql`${suppliersTable.name} ILIKE ${searchPattern} ESCAPE '\\'`
								)!
							)
						)
						.orderBy(desc(purchasesTable.createdAt))
						.limit(perEntityLimit)
				: Promise.resolve([])
		]);

		const formattedProducts: GlobalSearchResultItem[] = products.map((p) => ({
			type: 'Product',
			id: p.id,
			title: p.name,
			subtitle: [p.genericName, p.manufacturer].filter(Boolean).join(' • ') || 'Formulation master',
			href: `/inventory/products`
		}));

		const formattedBatches: GlobalSearchResultItem[] = batches.map((b) => ({
			type: 'Batch',
			id: b.id,
			title: `Batch ${b.batchNo} — ${b.productName}`,
			subtitle: `Exp: ${b.expiryDate} • Stock: ${b.quantityRemaining}`,
			href: `/inventory/batches`
		}));

		const formattedCustomers: GlobalSearchResultItem[] = customers.map((c) => ({
			type: 'Customer',
			id: c.id,
			title: c.name,
			subtitle:
				[c.code ? `Code: ${c.code}` : null, c.phone].filter(Boolean).join(' • ') || 'No phone',
			href: `/customers/${c.id}`
		}));

		const formattedSuppliers: GlobalSearchResultItem[] = suppliers.map((s) => ({
			type: 'Supplier',
			id: s.id,
			title: s.name,
			subtitle:
				[s.code ? `Code: ${s.code}` : null, s.phone].filter(Boolean).join(' • ') || 'No phone',
			href: `/suppliers/${s.id}`
		}));

		const formattedSales: GlobalSearchResultItem[] = sales.map((s) => ({
			type: 'Sale',
			id: s.id,
			title: s.status === 'cancelled' ? `${s.invoiceNumber} [CANCELLED]` : s.invoiceNumber,
			subtitle: `${s.status === 'cancelled' ? 'Voided • ' : ''}Customer: ${s.customerName || 'Walk-in'}`,
			href: `/sales/${s.id}`
		}));

		const formattedPurchases: GlobalSearchResultItem[] = purchases.map((p) => ({
			type: 'Purchase',
			id: p.id,
			title:
				p.status === 'cancelled'
					? `${p.invoiceNumber || 'Purchase'} [CANCELLED]`
					: p.invoiceNumber || 'Purchase',
			subtitle: `${p.status === 'cancelled' ? 'Voided • ' : ''}Supplier: ${p.supplierName || 'N/A'}`,
			href: `/purchases/${p.id}`
		}));

		const combinedItems = [
			...formattedProducts,
			...formattedBatches,
			...formattedCustomers,
			...formattedSuppliers,
			...formattedSales,
			...formattedPurchases
		];

		return jsonResponse({
			items: combinedItems,
			groups: {
				products: formattedProducts,
				batches: formattedBatches,
				customers: formattedCustomers,
				suppliers: formattedSuppliers,
				sales: formattedSales,
				purchases: formattedPurchases
			}
		});
	} catch (err: unknown) {
		const message = err instanceof Error ? err.message : 'Search failed';
		return errorResponse('INTERNAL_ERROR', message, 500);
	}
}
