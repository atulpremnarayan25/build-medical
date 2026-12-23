import type { RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import { storesTable, productsTable, salesTable } from '$lib/server/db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import { finalizeSale, BillingError } from '$lib/server/billing/engine.js';
import { logSyncOutbox } from '$lib/server/db/sync/outbox.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orderAttempts = new Map<string, { count: number; firstAttempt: number }>();
const ORDER_WINDOW_MS = 60 * 1000;
const MAX_ORDERS_PER_WINDOW = 10;

function isOrderRateLimited(key: string): boolean {
	const now = Date.now();
	const rec = orderAttempts.get(key);
	if (!rec || now - rec.firstAttempt > ORDER_WINDOW_MS) {
		if (orderAttempts.size > 1000) {
			for (const [k, v] of orderAttempts.entries()) {
				if (now - v.firstAttempt > ORDER_WINDOW_MS) orderAttempts.delete(k);
			}
		}
		orderAttempts.set(key, { count: 1, firstAttempt: now });
		return false;
	}
	if (rec.count >= MAX_ORDERS_PER_WINDOW) return true;
	rec.count += 1;
	return false;
}

export const POST: RequestHandler = async ({ params, request, getClientAddress }) => {
	const { storeSlug } = params;
	if (!storeSlug) {
		return errorResponse('BAD_REQUEST', 'Store slug is required', 400);
	}

	let clientIp: string;
	try {
		clientIp = getClientAddress();
	} catch {
		clientIp = 'local';
	}
	if (isOrderRateLimited(`${clientIp}:${storeSlug.toLowerCase().trim()}`)) {
		return errorResponse('RATE_LIMITED', 'Too many order requests. Please wait a minute.', 429);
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

	// Merge duplicate productIds and validate integer quantities & UUIDs
	const mergedQty = new Map<string, number>();
	for (const it of items) {
		const qty = Number(it.quantity);
		if (typeof it.productId !== 'string' || !UUID_RE.test(it.productId)) {
			return errorResponse('BAD_REQUEST', 'Each item must have a valid product UUID', 400);
		}
		if (!Number.isInteger(qty) || qty <= 0 || qty > 100) {
			return errorResponse(
				'BAD_REQUEST',
				'Each item quantity must be a whole number between 1 and 100',
				400
			);
		}
		mergedQty.set(it.productId, (mergedQty.get(it.productId) || 0) + qty);
	}

	const productIds = [...mergedQty.keys()];
	const dbProducts = await db
		.select()
		.from(productsTable)
		.where(
			and(
				inArray(productsTable.id, productIds),
				eq(productsTable.storeId, store.id),
				eq(productsTable.isActive, true),
				eq(productsTable.isDeleted, false)
			)
		);

	if (dbProducts.length !== productIds.length) {
		return errorResponse(
			'BAD_REQUEST',
			'One or more items do not belong to this pharmacy storefront',
			400
		);
	}

	// Block regulated prescription-only drugs from unverified anonymous checkout
	const restricted = dbProducts.find((p) => {
		const sched = (p.drugSchedule || '').toUpperCase();
		return sched === 'H' || sched === 'H1' || sched === 'X';
	});
	if (restricted) {
		return errorResponse(
			'PRESCRIPTION_REQUIRED',
			`"${restricted.name}" is a Schedule ${restricted.drugSchedule} medicine and requires in-store prescription verification.`,
			422
		);
	}

	const today = (() => {
		const d = new Date();
		const mm = String(d.getMonth() + 1).padStart(2, '0');
		const dd = String(d.getDate()).padStart(2, '0');
		return `${d.getFullYear()}-${mm}-${dd}`;
	})();
	const orderNotes = `[Online Storefront Order] Customer: ${customerName.trim()} (${cleanPhone}) | Delivery: ${deliveryAddress?.trim() || 'Counter Pickup'}${notes?.trim() ? ' | ' + notes.trim() : ''}`;

	try {
		// Create/keep anonymous walk-in customerId=null so unverified phone numbers
		// cannot attach unpaid debt to an existing credit customer's khata ledger.
		const invoice = await finalizeSale(
			{
				saleType: 'retail',
				customerId: null,
				patientName: customerName.trim(),
				notes: orderNotes,
				amountPaidAtSaleRupees: 0, // Unpaid COD / Online Pending
				items: [...mergedQty.entries()].map(([productId, quantity]) => ({
					productId,
					quantity
				}))
			},
			{
				today,
				storeId: store.id
			}
		);

		// Mark sale as online_pending and log to sync_outbox
		await db.transaction(async (tx) => {
			const [updatedSale] = await tx
				.update(salesTable)
				.set({
					status: 'online_pending',
					paymentStatus: 'credit',
					updatedAt: new Date()
				})
				.where(eq(salesTable.id, invoice.id))
				.returning();
			if (updatedSale) {
				await logSyncOutbox(tx, 'sales', updatedSale.id, 'update', updatedSale, store.id);
			}
		});

		return jsonResponse(
			{
				orderId: invoice.id,
				invoiceNumber: invoice.invoiceNumber,
				customerName: customerName.trim(),
				customerPhone: cleanPhone,
				deliveryAddress: deliveryAddress || null,
				itemsCount: mergedQty.size,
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
		if (err instanceof BillingError) {
			return errorResponse(err.code, err.message, err.status);
		}
		return errorResponse('ORDER_FAILED', err.message || 'Failed to place online order', 400);
	}
};
