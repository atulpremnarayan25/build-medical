import { json, type RequestHandler } from '@sveltejs/kit';
import { db } from '$lib/server/db/index';
import { syncOutboxTable } from '$lib/server/db/schema';
import { and, asc, eq, gt, or } from 'drizzle-orm';

export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user || locals.user.role !== 'owner_admin') {
		return json({ error: 'Forbidden: Admin role required' }, { status: 403 });
	}

	if (!locals.user.storeId) {
		return json({ error: 'storeId required for multi-tenant sync' }, { status: 400 });
	}

	const since = url.searchParams.get('since');
	const sinceId = url.searchParams.get('sinceId');
	const callerNode = url.searchParams.get('clientId') || 'store_server';

	const conditions = [
		eq(syncOutboxTable.targetNode, callerNode),
		eq(syncOutboxTable.storeId, locals.user.storeId)
	];

	if (since) {
		const sinceDate = new Date(since);
		if (Number.isNaN(sinceDate.getTime())) {
			return json({ error: 'Invalid "since" timestamp parameter' }, { status: 400 });
		}
		if (sinceId) {
			conditions.push(
				or(
					gt(syncOutboxTable.createdAt, sinceDate),
					and(eq(syncOutboxTable.createdAt, sinceDate), gt(syncOutboxTable.id, sinceId))
				)!
			);
		} else {
			conditions.push(gt(syncOutboxTable.createdAt, sinceDate));
		}
	}

	const rawLimit = parseInt(url.searchParams.get('limit') || '500', 10);
	const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 500;

	const entries = await db
		.select()
		.from(syncOutboxTable)
		.where(and(...conditions))
		.orderBy(asc(syncOutboxTable.createdAt), asc(syncOutboxTable.id))
		.limit(limit);

	const last = entries[entries.length - 1];
	return json({
		items: entries,
		nextCursor: last ? { since: last.createdAt.toISOString(), sinceId: last.id } : null
	});
};
