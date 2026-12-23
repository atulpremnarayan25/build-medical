import { inventoryService } from '$lib/server/servicesLocator';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils';
import type { RequestEvent } from './$types';

export async function GET({ url, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		const rawDays = parseInt(url.searchParams.get('days') || '90', 10);
		const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(rawDays, 3650) : 90;
		const nearExpiryBatches = await inventoryService.getExpiringBatches(
			days,
			locals.user.storeId || undefined
		);
		return jsonResponse(nearExpiryBatches);
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}
