import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	productsTable,
	batchesTable,
	productUnitsTable
} from '$lib/server/db/schema.js';
import { eq, and, sql, ilike, or, gte, inArray } from 'drizzle-orm';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';

export const GET: RequestHandler = async ({ params, url }) => {
	const { storeSlug } = params;
	if (!storeSlug) {
		return errorResponse('BAD_REQUEST', 'Store slug is required', 400);
	}

	const store = await db.query.storesTable.findFirst({
		where: and(eq(storesTable.slug, storeSlug.toLowerCase().trim()), eq(storesTable.isActive, true))
	});

	if (!store) {
		return errorResponse('NOT_FOUND', `Storefront "${storeSlug}" not found or inactive`, 404);
	}

	const search = url.searchParams.get('search')?.trim();
	const category = url.searchParams.get('category')?.trim();

	const conditions = [
		eq(productsTable.storeId, store.id),
		eq(productsTable.isActive, true),
		eq(productsTable.isDeleted, false)
	];

	if (category) {
		conditions.push(eq(productsTable.category, category));
	}

	if (search) {
		conditions.push(
			or(
				ilike(productsTable.name, `%${search}%`),
				ilike(productsTable.genericName, `%${search}%`),
				ilike(productsTable.manufacturer, `%${search}%`)
			)!
		);
	}

	// Fetch products
	const products = await db
		.select({
			id: productsTable.id,
			name: productsTable.name,
			genericName: productsTable.genericName,
			category: productsTable.category,
			manufacturer: productsTable.manufacturer,
			packSize: productsTable.packSize,
			baseUnit: productsTable.baseUnit,
			mrp: productsTable.mrp,
			sellingRate: productsTable.sellingRate,
			drugSchedule: productsTable.drugSchedule
		})
		.from(productsTable)
		.where(and(...conditions))
		.orderBy(productsTable.name);

	if (products.length === 0) {
		return jsonResponse({ products: [], categories: [] });
	}

	const productIds = products.map((p) => p.id);
	const d = new Date();
	const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

	// Aggregate non-expired batch stock per product (strictly > today per FEFO rules)
	const stockRows = await db
		.select({
			productId: batchesTable.productId,
			totalRemaining: sql<string>`coalesce(sum(case when ${batchesTable.expiryDate} > ${today} then cast(${batchesTable.quantityRemaining} as numeric) else 0 end), 0)`
		})
		.from(batchesTable)
		.where(
			and(
				inArray(batchesTable.productId, productIds),
				eq(batchesTable.isDeleted, false),
				gte(batchesTable.quantityRemaining, '0')
			)
		)
		.groupBy(batchesTable.productId);

	const stockMap = new Map<string, number>();
	for (const row of stockRows) {
		stockMap.set(row.productId, Math.max(0, Math.floor(Number(row.totalRemaining))));
	}

	// Extract unique categories for catalog filter
	const allCategories = await db
		.selectDistinct({ category: productsTable.category })
		.from(productsTable)
		.where(and(eq(productsTable.storeId, store.id), eq(productsTable.isActive, true)));

	const categories = allCategories
		.map((c) => c.category)
		.filter((c): c is string => Boolean(c))
		.sort();

	const items = products.map((p) => {
		const stock = stockMap.get(p.id) ?? 0;
		const schedule = p.drugSchedule?.toLowerCase() || 'none';
		const prescriptionRequired = schedule !== 'none' && schedule !== 'otc';

		return {
			id: p.id,
			name: p.name,
			genericName: p.genericName,
			category: p.category || 'General',
			manufacturer: p.manufacturer || '',
			packSize: p.packSize || 1,
			baseUnit: p.baseUnit || 'Unit',
			mrp: Number(p.mrp || 0),
			sellingRate: Number(p.sellingRate || p.mrp || 0),
			drugSchedule: p.drugSchedule,
			prescriptionRequired,
			inStock: stock > 0,
			totalStock: stock
		};
	});

	return jsonResponse({
		products: items,
		categories
	});
};
