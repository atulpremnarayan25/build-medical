import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types.js';
import { db } from '$lib/server/db/index.js';
import { storesTable, productsTable, batchesTable } from '$lib/server/db/schema.js';
import { eq, and, sql, gte, inArray } from 'drizzle-orm';

export const load: PageServerLoad = async ({ params }) => {
	const { storeSlug } = params;
	if (!storeSlug) {
		throw error(404, 'Store slug required');
	}

	const store = await db.query.storesTable.findFirst({
		where: and(eq(storesTable.slug, storeSlug.toLowerCase().trim()), eq(storesTable.isActive, true))
	});

	if (!store) {
		throw error(404, `Pharmacy "${storeSlug}" does not exist or is currently inactive.`);
	}

	// Fetch active products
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
		.where(
			and(
				eq(productsTable.storeId, store.id),
				eq(productsTable.isActive, true),
				eq(productsTable.isDeleted, false)
			)
		)
		.orderBy(productsTable.name);

	const d = new Date();
	const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	const productIds = products.map((p) => p.id);

	const stockMap = new Map<string, number>();
	if (productIds.length > 0) {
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

		for (const row of stockRows) {
			stockMap.set(row.productId, Math.max(0, Math.floor(Number(row.totalRemaining))));
		}
	}

	const categories = [
		...new Set(products.map((p) => p.category).filter((c): c is string => Boolean(c)))
	].sort();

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

	return {
		store: {
			id: store.id,
			name: store.name,
			slug: store.slug,
			description: store.description,
			logoUrl: store.logoUrl,
			bannerUrl: store.bannerUrl,
			address: store.address,
			phone: store.phone,
			email: store.email,
			gstin: store.gstin,
			drugLicenseNo: store.drugLicenseNo
		},
		products: items,
		categories
	};
};
