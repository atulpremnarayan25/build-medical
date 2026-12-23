import { inventoryService } from '$lib/server/servicesLocator';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils';
import type { RequestEvent } from './$types';

export async function GET({ url, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		const rawThreshold = parseInt(url.searchParams.get('threshold') || '10', 10);
		const threshold =
			Number.isFinite(rawThreshold) && rawThreshold >= 0 ? Math.min(rawThreshold, 100000) : 10;
		const lowStockBatches = await inventoryService.getLowStockBatches(
			threshold,
			locals.user.storeId || undefined
		);
		return jsonResponse(lowStockBatches);
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}
