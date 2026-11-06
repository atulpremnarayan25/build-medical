import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index';
import { syncOutboxTable } from '$lib/server/db/schema';
import { env } from '$env/dynamic/private';
import { and, eq, gt } from 'drizzle-orm';

export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user || locals.user.role !== 'owner_admin') {
		return json({ error: 'Forbidden: Admin role required' }, { status: 403 });
	}

	if (!locals.user.storeId) {
		return json({ error: 'storeId required for multi-tenant sync' }, { status: 400 });
	}

	const since = url.searchParams.get('since');
	const callerNode = url.searchParams.get('clientId') || 'store_server';

	const conditions = [
		eq(syncOutboxTable.targetNode, callerNode),
		eq(syncOutboxTable.storeId, locals.user.storeId)
	];

	if (since) {
		const sinceDate = new Date(since);
		if (!isNaN(sinceDate.getTime())) {
			conditions.push(gt(syncOutboxTable.createdAt, sinceDate));
		}
	}

	const entries = await db
		.select()
		.from(syncOutboxTable)
		.where(and(...conditions))
		.orderBy(syncOutboxTable.createdAt);

	return json({ items: entries });
};
