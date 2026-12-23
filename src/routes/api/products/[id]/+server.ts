import { productService, inventoryService } from '$lib/server/servicesLocator';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils';
import type { RequestEvent } from './$types';

export async function GET({ params, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		const { id } = params;
		const storeId = locals.user.storeId || undefined;
		const product = await productService.getProduct(id, storeId);

		if (!product) {
			return errorResponse('NOT_FOUND', 'Product not found', 404);
		}

		if (
			locals.user.storeId &&
			(product as any).storeId &&
			(product as any).storeId !== locals.user.storeId
		) {
			return errorResponse('FORBIDDEN', 'Cross-tenant access denied', 403);
		}

		const batches = await inventoryService.getBatchesByProduct(id, storeId);

		// Currently, product type in types/product.ts doesn't have product_units
		// We'll append batches (as "batches summary") to make it conform smoothly to instructions.
		return jsonResponse({
			...product,
			product_units: [], // Placeholder since it's not present in types but spec requires it
			batches
		});
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}

export async function PATCH({ params, request, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		if (locals.user.role !== 'owner_admin') {
			return errorResponse('FORBIDDEN', 'Only owner_admin can modify products', 403);
		}

		const { id } = params;
		const input = await request.json();
		const product = await productService.getProduct(id);

		if (!product) {
			return errorResponse('NOT_FOUND', 'Product not found', 404);
		}

		if (
			locals.user.storeId &&
			(product as any).storeId &&
			(product as any).storeId !== locals.user.storeId
		) {
			return errorResponse('FORBIDDEN', 'Cross-tenant access denied', 403);
		}

		const updatedProduct = await productService.updateProduct(id, input);
		return jsonResponse(updatedProduct);
	} catch (err: any) {
		return errorResponse('BAD_REQUEST', err.message, 400);
	}
}
