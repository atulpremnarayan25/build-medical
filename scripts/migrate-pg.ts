import 'dotenv/config';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import postgres from 'postgres';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import {
	applyPgliteMigrations,
	applyPostgresMigrations
} from '../src/lib/server/db/pgliteMigrations.js';

export async function runMigrations(): Promise<void> {
	const configuredUrl = process.env.DATABASE_URL?.trim();
	const forcePglite = process.env.USE_PGLITE === 'true';

	if (configuredUrl && !forcePglite) {
		const sqlClient = postgres(configuredUrl, {
			max: 1,
			connect_timeout: 15,
			onnotice: () => {}
		});
		try {
			await applyPostgresMigrations(sqlClient, { silent: false });
			console.log('PostgreSQL migrations on external database completed successfully.');
		} finally {
			await sqlClient.end({ timeout: 5 });
		}
		return;
	}

	const dataDir = path.resolve(process.cwd(), process.env.PGLITE_DATA_DIR || 'data/pglite');
	if (!fs.existsSync(dataDir)) {
		fs.mkdirSync(dataDir, { recursive: true });
	}

	const lockPath = path.join(dataDir, '.mederp.lock');
	if (fs.existsSync(lockPath)) {
		const ownerPid = Number(fs.readFileSync(lockPath, 'utf-8').trim());
		if (Number.isInteger(ownerPid) && ownerPid > 0 && ownerPid !== process.pid) {
			try {
				process.kill(ownerPid, 0);
				throw new Error(
					`Embedded PGlite (${dataDir}) is currently open in running server PID ${ownerPid} (which automatically runs migrations on startup). Stop the server first if you want to run migrate-pg.ts directly.`
				);
			} catch (err: unknown) {
				if (err instanceof Error && err.message.includes('currently open in running server')) {
					throw err;
				}
			}
		}
	}

	const client = await PGlite.create({
		dataDir,
		extensions: { pg_trgm }
	});

	try {
		await applyPgliteMigrations(client, { silent: false });
		console.log('PostgreSQL migrations on embedded PGlite completed successfully.');
	} finally {
		await client.close();
	}
}

const isDirectExecution =
	Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
	runMigrations().catch((err) => {
		console.error('Migration failed:', err instanceof Error ? err.message : err);
		process.exit(1);
	});
}
