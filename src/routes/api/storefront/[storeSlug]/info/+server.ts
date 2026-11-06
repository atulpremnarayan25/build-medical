import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import { storesTable } from '$lib/server/db/schema.js';
import { eq, and } from 'drizzle-orm';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';

export const GET: RequestHandler = async ({ params }) => {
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

	return jsonResponse({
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
		drugLicenseNo: store.drugLicenseNo,
		invoicePrefix: store.invoicePrefix
	});
};
