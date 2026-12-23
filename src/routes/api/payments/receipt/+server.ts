import { json } from '@sveltejs/kit';
import { paymentService } from '$lib/server/servicesLocator.js';

export async function POST({ request, locals }) {
	if (!locals.user) {
		return new Response('Unauthorized', { status: 401 });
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
			type: 'received',
			partyType: 'customer',
			createdBy: locals.user.id,
			...(locals.user.storeId ? { storeId: locals.user.storeId } : {})
		});
		return json(payment);
	} catch (err: any) {
		return new Response(JSON.stringify({ error: err.message || 'Failed to record receipt' }), {
			status: 400,
			headers: { 'Content-Type': 'application/json' }
		});
	}
}
