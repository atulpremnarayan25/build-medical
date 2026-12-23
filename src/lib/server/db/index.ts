import { drizzle as drizzlePg, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import postgres from 'postgres';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.js';
import { applyPgliteMigrations } from './pgliteMigrations.js';

type AppDatabase = PostgresJsDatabase<typeof schema>;

declare global {
	var __mederp_pglite_client__: PGlite | undefined;
	var __mederp_db_instance__: AppDatabase | undefined;
	var __mederp_using_pglite__: boolean | undefined;
}

/**
 * PostgreSQL connection (Store Server / Cloud share this schema — spec §0).
 *
 * - Production / Store Server: When `DATABASE_URL` is configured (and `USE_PGLITE !== 'true'`),
 *   uses `postgres-js` with tuned connection pooling and idle connection recycling.
 * - Zero-Config Local Dev & Automated Tests: Falls back to embedded PostgreSQL (`@electric-sql/pglite`)
 *   with `pg_trgm` enabled (`memory://` under Vitest, `data/pglite` in local dev) and
 *   automatically applies `migrations-pg/*.sql`.
 */
const configuredUrl = process.env.DATABASE_URL?.trim();
const forcePglite = process.env.USE_PGLITE === 'true';
const useExternalPostgres = Boolean(configuredUrl) && !forcePglite;

if (!globalThis.__mederp_db_instance__) {
	if (useExternalPostgres && configuredUrl) {
		const client = postgres(configuredUrl, {
			max: Number(process.env.DB_POOL_MAX) || (process.env.NODE_ENV === 'production' ? 20 : 10),
			idle_timeout: Number(process.env.DB_IDLE_TIMEOUT) || 20,
			connect_timeout: Number(process.env.DB_CONNECT_TIMEOUT) || 10,
			max_lifetime: 60 * 30, // 30 minutes connection recycling to prevent stale pool connections
			onnotice: () => {} // Silence notice noise
		});

		globalThis.__mederp_db_instance__ = drizzlePg(client, { schema });
		globalThis.__mederp_using_pglite__ = false;
	} else {
		const isTestEnv = Boolean(process.env.VITEST);
		let pglite = globalThis.__mederp_pglite_client__;

		if (!pglite) {
			if (isTestEnv && !process.env.PGLITE_DATA_DIR) {
				pglite = await PGlite.create({
					extensions: { pg_trgm }
				});
			} else {
				const dataDir = path.resolve(process.cwd(), process.env.PGLITE_DATA_DIR || 'data/pglite');
				if (!fs.existsSync(dataDir)) {
					fs.mkdirSync(dataDir, { recursive: true });
				}
				pglite = await PGlite.create({
					dataDir,
					extensions: { pg_trgm }
				});
			}
			await applyPgliteMigrations(pglite, { silent: isTestEnv });
			globalThis.__mederp_pglite_client__ = pglite;
		}

		globalThis.__mederp_db_instance__ = drizzlePglite(pglite, {
			schema
		}) as unknown as AppDatabase;
		globalThis.__mederp_using_pglite__ = true;
	}
}

export const db: AppDatabase = globalThis.__mederp_db_instance__;
export const isUsingPglite: boolean = Boolean(globalThis.__mederp_using_pglite__);

export function getPgliteClient(): PGlite | undefined {
	return globalThis.__mederp_pglite_client__;
}
