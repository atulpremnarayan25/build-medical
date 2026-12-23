import { customerService } from '$lib/server/servicesLocator';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils';
import type { RequestEvent } from './$types';

export async function GET({ params, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		const { id } = params;
		const storeId = locals.user.storeId || undefined;
		const customer = await customerService.getCustomer(id, storeId);
		if (!customer) {
			return errorResponse('NOT_FOUND', 'Customer not found', 404);
		}

		if (
			locals.user.storeId &&
			(customer as any).storeId &&
			(customer as any).storeId !== locals.user.storeId
		) {
			return errorResponse('FORBIDDEN', 'Cross-tenant access denied', 403);
		}

		return jsonResponse(customer);
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}

const ADMIN_ONLY_CUSTOMER_FIELDS = [
	'creditLimit',
	'creditDays',
	'openingBalance',
	'defaultAddAmount',
	'defaultAddDetail',
	'defaultLessAmount',
	'defaultLessDetail',
	'active'
];

export async function PATCH({ params, request, locals }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}
		const input = await request.json();

		if (
			locals.user.role !== 'owner_admin' &&
			ADMIN_ONLY_CUSTOMER_FIELDS.some((field) => input[field] !== undefined)
		) {
			return errorResponse(
				'FORBIDDEN',
				'Only owner_admin can modify financial or status fields on customers',
				403
			);
		}

		const { id } = params;
		const storeId = locals.user.storeId || undefined;
		const customer = await customerService.getCustomer(id, storeId);

		if (!customer) {
			return errorResponse('NOT_FOUND', 'Customer not found', 404);
		}

		if (locals.user.storeId && customer.storeId && customer.storeId !== locals.user.storeId) {
			return errorResponse('FORBIDDEN', 'Cross-tenant access denied', 403);
		}

		const updatedCustomer = await customerService.updateCustomer(id, input);
		return jsonResponse(updatedCustomer);
	} catch (err: any) {
		return errorResponse('BAD_REQUEST', err.message, 400);
	}
}
