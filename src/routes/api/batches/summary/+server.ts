import { json } from '@sveltejs/kit';
import { inventoryService } from '$lib/server/servicesLocator.js';
import type { RequestEvent } from './$types.js';

export async function GET({ url, locals }: RequestEvent) {
	if (!locals.user) {
		return new Response('Unauthorized', { status: 401 });
	}

	const type = url.searchParams.get('type');
	const storeId = locals.user.storeId || undefined;
	if (type === 'low-stock') {
		const rawThreshold = parseInt(url.searchParams.get('threshold') || '10', 10);
		const threshold =
			Number.isFinite(rawThreshold) && rawThreshold >= 0 ? Math.min(rawThreshold, 100000) : 10;
		const batches = await inventoryService.getLowStockBatches(threshold, storeId);
		return json(batches);
	}
	if (type === 'expired') {
		const batches = await inventoryService.getExpiredBatches(storeId);
		return json(batches);
	}
	if (type === 'expiring') {
		const rawDays = parseInt(url.searchParams.get('days') || '90', 10);
		const days = Number.isFinite(rawDays) && rawDays > 0 ? Math.min(rawDays, 3650) : 90;
		const batches = await inventoryService.getExpiringBatches(days, storeId);
		return json(batches);
	}
	if (type === 'out-of-stock-count') {
		const count = await inventoryService.getOutOfStockProductCount(storeId);
		return json(count);
	}

	return json({ error: 'Invalid type' }, { status: 400 });
}
