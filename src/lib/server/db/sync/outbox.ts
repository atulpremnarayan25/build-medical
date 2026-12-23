import { syncOutboxTable } from '../schema';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PgTransaction } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../schema';

export type Tx =
	| PgTransaction<any, typeof schema, ExtractTablesWithRelations<typeof schema>>
	| PostgresJsDatabase<typeof schema>;

type OutboxWriter = Pick<PostgresJsDatabase<typeof schema>, 'insert'>;

/**
 * Logs a write operation to the sync_outbox for eventual replication to the other node.
 * Must be called within the same database transaction as the primary write.
 *
 * @param tx Drizzle transaction or database executor
 * @param tableName The table affected (e.g. 'sales', 'products')
 * @param rowId The UUID of the row that was affected
 * @param operation The operation type: 'insert', 'update', or 'delete'
 * @param payload The complete row payload (if insert/update) or just id (if delete)
 */
export async function logSyncOutbox(
	tx: OutboxWriter,
	tableName: string,
	rowId: string,
	operation: 'insert' | 'update' | 'delete',
	payload: any,
	storeId?: string | null
) {
	// In v1, there are only two nodes: 'store_server' and 'cloud'
	const currentNode = process.env.NODE_ID || 'store_server';
	const targetNode = currentNode === 'store_server' ? 'cloud' : 'store_server';
	const resolvedStoreId = storeId || payload?.storeId || null;

	await tx.insert(syncOutboxTable).values({
		tableName,
		rowId,
		operation,
		payload,
		targetNode,
		storeId: resolvedStoreId
	});
}
