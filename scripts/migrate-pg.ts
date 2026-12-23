import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import fs from 'fs';
import path from 'path';
import { applyPgliteMigrations } from '../src/lib/server/db/pgliteMigrations.js';

export async function runMigrations(): Promise<void> {
	const dataDir = path.resolve(process.cwd(), process.env.PGLITE_DATA_DIR || 'data/pglite');
	if (!fs.existsSync(dataDir)) {
		fs.mkdirSync(dataDir, { recursive: true });
	}

	const client = await PGlite.create({
		dataDir,
		extensions: { pg_trgm }
	});

	try {
		await applyPgliteMigrations(client, { silent: false });
		console.log('PostgreSQL migrations on PGlite completed successfully.');
	} finally {
		await client.close();
	}
}

if (import.meta.url === `file://${process.argv[1]}`) {
	runMigrations().catch((err) => {
		console.error('Migration failed:', err);
		process.exit(1);
	});
}
