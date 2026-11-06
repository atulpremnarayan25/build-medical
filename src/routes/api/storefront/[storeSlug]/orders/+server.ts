import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	productsTable,
	customersTable,
	salesTable
} from '$lib/server/db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import { finalizeSale } from '$lib/server/billing/engine.js';
import { v4 as uuidv4 } from 'uuid';

export const POST: RequestHandler = async ({ params, request }) => {
	const { storeSlug } = params;
	if (!storeSlug) {
		return errorResponse('BAD_REQUEST', 'Store slug is required', 400);
	}

	const store = await db.query.storesTable.findFirst({
		where: and(eq(storesTable.slug, storeSlug.toLowerCase().trim()), eq(storesTable.isActive, true))
	});

	if (!store) {
		return errorResponse('NOT_FOUND', `Storefront "${storeSlug}" not found or inactive`, 404);
	}

	let body: any;
	try {
		body = await request.json();
	} catch {
		return errorResponse('BAD_REQUEST', 'Invalid JSON payload', 400);
	}

	const { customerName, customerPhone, deliveryAddress, notes, items } = body;

	if (!customerName || typeof customerName !== 'string' || !customerName.trim()) {
		return errorResponse('BAD_REQUEST', 'Customer name is required', 400);
	}

	const cleanPhone = String(customerPhone || '').replace(/\D/g, '');
	if (cleanPhone.length < 10) {
		return errorResponse('BAD_REQUEST', 'Valid 10-digit customer mobile number is required', 400);
	}

	if (!Array.isArray(items) || items.length === 0) {
		return errorResponse('BAD_REQUEST', 'Order must contain at least one item', 400);
	}

	for (const it of items) {
		const qty = Number(it.quantity);
		if (!it.productId || isNaN(qty) || qty <= 0) {
			return errorResponse('BAD_REQUEST', 'Each item must have a valid productId and positive quantity', 400);
		}
	}

	// Verify all items belong to this store
	const productIds = items.map((i: any) => i.productId);
	const dbProducts = await db
		.select()
		.from(productsTable)
		.where(and(inArray(productsTable.id, productIds), eq(productsTable.storeId, store.id)));

	if (dbProducts.length !== productIds.length) {
		return errorResponse('BAD_REQUEST', 'One or more items do not belong to this pharmacy storefront', 400);
	}

	// Link or create customer record for this store
	let customer = await db.query.customersTable.findFirst({
		where: and(eq(customersTable.storeId, store.id), eq(customersTable.contactPhone, cleanPhone))
	});

	if (!customer) {
		const [newCust] = await db
			.insert(customersTable)
			.values({
				id: uuidv4(),
				storeId: store.id,
				name: customerName.trim(),
				contactPhone: cleanPhone,
				address: deliveryAddress ? String(deliveryAddress).trim() : null,
				customerType: 'retail',
				isActive: true
			})
			.returning();
		customer = newCust;
	}

	const today = new Date().toISOString().split('T')[0];
	const orderNotes = `[Online Storefront Order] Delivery: ${deliveryAddress?.trim() || 'Counter Pickup'}${notes?.trim() ? ' | ' + notes.trim() : ''}`;

	try {
		// Finalize sale with inventory deduction and invoice sequence
		const invoice = await finalizeSale(
			{
				saleType: 'retail',
				customerId: customer.id,
				patientName: customerName.trim(),
				notes: orderNotes,
				amountPaidAtSaleRupees: 0, // Unpaid COD / Online Pending
				items: items.map((it: any) => ({
					productId: it.productId,
					quantity: Number(it.quantity)
				}))
			},
			{
				today,
				storeId: store.id
			}
		);

		// Tag sale record as online pending
		await db
			.update(salesTable)
			.set({
				status: 'online_pending',
				paymentStatus: 'credit'
			})
			.where(eq(salesTable.id, invoice.id));

		return jsonResponse(
			{
				orderId: invoice.id,
				invoiceNumber: invoice.invoiceNumber,
				customerName: customerName.trim(),
				customerPhone: cleanPhone,
				deliveryAddress: deliveryAddress || null,
				itemsCount: items.length,
				totalAmount: invoice.grandTotalRupees,
				status: 'online_pending',
				store: {
					name: store.name,
					phone: store.phone,
					address: store.address
				}
			},
			201
		);
	} catch (err: any) {
		return errorResponse('ORDER_FAILED', err.message || 'Failed to place online order', 400);
	}
};
