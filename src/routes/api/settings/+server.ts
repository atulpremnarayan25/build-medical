import { db } from '$lib/server/db/index.js';
import { storesTable } from '$lib/server/db/schema.js';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import { logAudit } from '$lib/server/audit.js';
import { eq, ne, and } from 'drizzle-orm';
import type { RequestEvent } from './$types.js';

function isSafeImageUrl(value: string): boolean {
	if (!value) return true;
	if (value.startsWith('/') && !value.startsWith('//')) return true;
	try {
		const parsed = new URL(value);
		return parsed.protocol === 'https:' || parsed.protocol === 'http:';
	} catch {
		return false;
	}
}

export async function GET({ locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		const store = await db.query.storesTable.findFirst({
			where: eq(storesTable.id, locals.user.storeId)
		});

		if (!store) {
			return errorResponse('NOT_FOUND', 'Store not found', 404);
		}

		return jsonResponse(store);
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}

export async function POST({ locals, request }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		if (locals.user.role !== 'owner_admin') {
			return errorResponse('FORBIDDEN', 'Only owner_admin can modify store settings', 403);
		}

		const body = await request.json();
		const storeId = locals.user.storeId;

		const store = await db.query.storesTable.findFirst({
			where: eq(storesTable.id, storeId)
		});

		const dl1 = body.drugLicenseNo !== undefined ? body.drugLicenseNo : body.drugLicense;
		const dl2 = body.drugLicenseNo2 !== undefined ? body.drugLicenseNo2 : body.drugLicense2;
		const prefix = body.invoicePrefix !== undefined ? body.invoicePrefix : body.prefix;
		const terms = body.invoiceTerms !== undefined ? body.invoiceTerms : body.terms;

		const updateData: Record<string, any> = {};
		if (body.name !== undefined) {
			const trimmedName = String(body.name).trim();
			if (!trimmedName) {
				return errorResponse('BAD_REQUEST', 'Store name cannot be empty', 400);
			}
			updateData.name = trimmedName;
		}
		if (body.address !== undefined) updateData.address = String(body.address).trim();
		if (body.phone !== undefined) updateData.phone = String(body.phone).trim();
		if (body.email !== undefined) updateData.email = String(body.email).trim();
		if (body.gstin !== undefined) updateData.gstin = String(body.gstin).trim();
		if (dl1 !== undefined) updateData.drugLicenseNo = String(dl1).trim();
		if (dl2 !== undefined) updateData.drugLicenseNo2 = String(dl2).trim();
		if (prefix !== undefined) updateData.invoicePrefix = String(prefix).trim();
		if (terms !== undefined) updateData.invoiceTerms = String(terms).trim();
		if (body.description !== undefined) updateData.description = String(body.description).trim();
		if (body.logoUrl !== undefined) {
			const logoUrl = String(body.logoUrl).trim();
			if (!isSafeImageUrl(logoUrl)) {
				return errorResponse('BAD_REQUEST', 'logoUrl must be an http(s) URL or relative path', 400);
			}
			updateData.logoUrl = logoUrl;
		}
		if (body.bannerUrl !== undefined) {
			const bannerUrl = String(body.bannerUrl).trim();
			if (!isSafeImageUrl(bannerUrl)) {
				return errorResponse(
					'BAD_REQUEST',
					'bannerUrl must be an http(s) URL or relative path',
					400
				);
			}
			updateData.bannerUrl = bannerUrl;
		}

		if (body.slug !== undefined) {
			const candidateSlug = String(body.slug).trim().toLowerCase();
			const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
			if (!slugRegex.test(candidateSlug) || candidateSlug.length < 2) {
				return errorResponse(
					'BAD_REQUEST',
					'Store slug must contain only lowercase letters, numbers, and hyphens (min 2 chars)',
					400
				);
			}

			const existingSlug = await db
				.select({ id: storesTable.id })
				.from(storesTable)
				.where(and(eq(storesTable.slug, candidateSlug), ne(storesTable.id, storeId)))
				.limit(1);

			if (existingSlug.length > 0) {
				return errorResponse(
					'CONFLICT',
					`The store slug "${candidateSlug}" is already taken by another store.`,
					409
				);
			}

			updateData.slug = candidateSlug;
		}

		if (Object.keys(updateData).length === 0) {
			return errorResponse('BAD_REQUEST', 'No settings fields provided to update', 400);
		}

		if (!store) {
			return errorResponse('NOT_FOUND', 'Store not found', 404);
		}

		const [updated] = await db
			.update(storesTable)
			.set(updateData)
			.where(eq(storesTable.id, store.id))
			.returning();
		await logAudit(db, {
			storeId: store.id,
			entityType: 'store',
			entityId: store.id,
			action: 'settings_change',
			performedBy: locals.user.id,
			beforeValue: store as unknown as Record<string, any>,
			afterValue: updateData
		});
		return jsonResponse(updated);
	} catch (err: any) {
		console.error('Failed to update store settings:', err);
		return errorResponse('BAD_REQUEST', 'Failed to update store settings', 400);
	}
}
