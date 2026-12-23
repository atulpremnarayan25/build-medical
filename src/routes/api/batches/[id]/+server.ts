import { json, error } from '@sveltejs/kit';
import { inventoryService } from '$lib/server/servicesLocator.js';
import { errorResponse } from '$lib/server/apiUtils.js';

export async function GET({ params, locals }: any) {
	if (!locals.user) {
		return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
	}
	const batch = await inventoryService.getBatch(params.id, locals.user.storeId || undefined);
	if (!batch) throw error(404, 'Batch not found');
	return json(batch);
}

export async function PATCH({ params, request, locals }: any) {
	if (!locals.user) {
		return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
	}
	if (locals.user.role !== 'owner_admin') {
		return errorResponse('FORBIDDEN', 'Forbidden: Admin role required', 403);
	}
	const data = await request.json();
	if (
		data.quantity !== undefined &&
		(!Number.isFinite(Number(data.quantity)) || Number(data.quantity) < 0)
	) {
		return errorResponse('VALIDATION_ERROR', 'Quantity must be a non-negative finite number', 400);
	}
	try {
		const batch = await inventoryService.updateBatch(
			params.id,
			data,
			locals.user.storeId || undefined
		);
		return json(batch);
	} catch (err: any) {
		return errorResponse('NOT_FOUND', err.message || 'Batch not found', 404);
	}
}
