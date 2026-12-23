import { json } from '@sveltejs/kit';
import { paymentService } from '$lib/server/servicesLocator.js';

export async function POST({ request, locals }) {
	if (!locals.user) {
		return new Response('Unauthorized', { status: 401 });
	}

	if (locals.user.role !== 'owner_admin') {
		return new Response(
			JSON.stringify({ error: 'Forbidden: Admin role required for supplier payments' }),
			{ status: 403, headers: { 'Content-Type': 'application/json' } }
		);
	}

	let data: any;
	try {
		data = await request.json();
	} catch {
		return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}
	const amount = Number(data?.amount);
	if (!Number.isFinite(amount) || amount <= 0) {
		return new Response(
			JSON.stringify({ error: 'Payment amount must be a positive finite number' }),
			{ status: 400, headers: { 'Content-Type': 'application/json' } }
		);
	}

	try {
		const payment = await paymentService.createPayment({
			...data,
			amount,
			type: 'made',
			partyType: 'supplier',
			createdBy: locals.user.id,
			...(locals.user.storeId ? { storeId: locals.user.storeId } : {})
		});
		return json(payment);
	} catch (err: any) {
		return new Response(JSON.stringify({ error: err.message || 'Failed to record payment' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}
}
