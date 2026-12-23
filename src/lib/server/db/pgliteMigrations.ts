import fs from 'fs';
import path from 'path';
import type { PGlite } from '@electric-sql/pglite';

/**
 * Applies all SQL migrations in `migrations-pg/` idempotently onto an embedded PGlite instance.
 * Tracks applied migration filenames in `_pglite_migrations` so subsequent boots are near-instant.
 */
export async function applyPgliteMigrations(
	client: PGlite,
	options: { silent?: boolean } = {}
): Promise<void> {
	await client.exec(`
		CREATE TABLE IF NOT EXISTS "_pglite_migrations" (
			"filename" text PRIMARY KEY,
			"applied_at" timestamptz NOT NULL DEFAULT now()
		);
	`);

	const appliedRes = await client.query<{ filename: string }>(
		`SELECT "filename" FROM "_pglite_migrations";`
	);
	const appliedSet = new Set(appliedRes.rows.map((r) => r.filename));

	const migrationsDir = path.resolve(process.cwd(), 'migrations-pg');
	if (!fs.existsSync(migrationsDir)) {
		return;
	}

	const files = fs
		.readdirSync(migrationsDir)
		.filter((f) => f.endsWith('.sql'))
		.sort();

	const pendingFiles = files.filter((f) => !appliedSet.has(f));
	if (pendingFiles.length === 0) {
		return;
	}

	if (!options.silent) {
		console.log(`Applying ${pendingFiles.length} PostgreSQL migration(s) on embedded PGlite...`);
	}

	for (const file of pendingFiles) {
		const filePath = path.join(migrationsDir, file);
		const sqlContent = fs.readFileSync(filePath, 'utf-8');
		const statements = sqlContent.split('--> statement-breakpoint');

		for (const rawStmt of statements) {
			const cleaned = rawStmt
				.split('\n')
				.filter((line) => !line.trim().startsWith('--'))
				.join('\n')
				.trim();

			if (!cleaned) continue;

			try {
				await client.exec(cleaned);
			} catch (err: unknown) {
				const msg = err instanceof Error ? err.message : String(err);
				if (!msg.includes('already exists')) {
					throw new Error(`Migration failed in ${file}: ${msg}`, { cause: err });
				}
			}
		}

		await client.query(
			`INSERT INTO "_pglite_migrations" ("filename") VALUES ($1) ON CONFLICT DO NOTHING;`,
			[file]
		);
	}
}
