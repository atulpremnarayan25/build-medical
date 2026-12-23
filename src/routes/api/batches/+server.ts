import { json } from '@sveltejs/kit';
import { inventoryService } from '$lib/server/servicesLocator.js';
import { errorResponse } from '$lib/server/apiUtils.js';

export async function GET({ url, locals }: any) {
	if (!locals.user) {
		return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
	}

	const productId = url.searchParams.get('productId');
	const active = url.searchParams.get('active');
	const storeId = locals.user.storeId || undefined;

	if (productId && active) {
		const batches = await inventoryService.getBatchesByProduct(productId, storeId);
		return json(batches.filter((b) => b.quantity > 0 && b.status !== 'expired'));
	}
	if (productId) {
		const batches = await inventoryService.getBatchesByProduct(productId, storeId);
		return json(batches);
	}
	const batches = await inventoryService.getBatches(storeId);
	return json(batches);
}

export async function POST({ request, locals }: any) {
	if (!locals.user) {
		return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
	}
	if (locals.user.role !== 'owner_admin') {
		return errorResponse('FORBIDDEN', 'Forbidden: Admin role required', 403);
	}
	const data = await request.json();
	if (!data?.productId || !data?.batchNumber || !data?.expiryDate) {
		return errorResponse(
			'VALIDATION_ERROR',
			'productId, batchNumber, and expiryDate are required',
			400
		);
	}
	if (
		data.quantity !== undefined &&
		(!Number.isFinite(Number(data.quantity)) || Number(data.quantity) < 0)
	) {
		return errorResponse('VALIDATION_ERROR', 'Quantity must be a non-negative finite number', 400);
	}
	try {
		const batch = await inventoryService.createBatch({
			...data,
			storeId: locals.user.storeId || undefined
		});
		return json(batch, { status: 201 });
	} catch (err: any) {
		return errorResponse('BAD_REQUEST', err.message || 'Failed to create batch', 400);
	}
}
