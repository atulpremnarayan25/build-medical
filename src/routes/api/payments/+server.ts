import { json } from '@sveltejs/kit';
import { paymentService } from '$lib/server/servicesLocator.js';
import { errorResponse } from '$lib/server/apiUtils.js';

export async function GET({ url, locals }: any) {
	if (!locals.user) {
		return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
	}

	const storeId = locals.user.storeId || undefined;
	const partyId = url.searchParams.get('partyId');
	if (partyId) {
		const payments = await paymentService.getPaymentsByParty(partyId, storeId);
		return json(payments);
	}

	const payments = await paymentService.getPayments(storeId);
	return json(payments);
}

export async function POST({ request, locals }) {
	if (!locals.user) {
		return new Response(JSON.stringify({ error: 'Unauthorized' }), {
			status: 401,
			headers: { 'Content-Type': 'application/json' }
		});
	}

	const data = await request.json();

	// Restrict supplier payouts to owner_admin
	const isSupplierPayment =
		data.partyType === 'supplier' || data.type === 'made' || data.type === 'out';
	if (isSupplierPayment && locals.user.role !== 'owner_admin') {
		return new Response(
			JSON.stringify({ error: 'Forbidden: Admin role required for supplier payments' }),
			{ status: 403, headers: { 'Content-Type': 'application/json' } }
		);
	}

	data.createdBy = locals.user.id;
	if (locals.user.storeId) {
		data.storeId = locals.user.storeId;
	}

	const payment = await paymentService.createPayment(data);
	return json(payment);
}
