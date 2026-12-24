import fs from 'fs';
import path from 'path';
import type { PGlite } from '@electric-sql/pglite';
import type postgres from 'postgres';

const DUPLICATE_OBJECT_SQLSTATES = new Set([
	'42P07', // duplicate_table / duplicate_relation (includes indexes)
	'42701', // duplicate_column
	'42710' // duplicate_object (constraints, extensions)
]);

/**
 * Checks whether a SQL chunk contains actual executable tokens outside `--` line comments
 * without stripping lines that might reside inside multi-line string literals.
 */
function hasExecutableSql(rawStmt: string): boolean {
	const trimmed = rawStmt.trim();
	if (!trimmed) return false;
	const withoutLeadingComments = trimmed.replace(/^(?:\s*--[^\n]*\n?)+/, '').trim();
	return withoutLeadingComments.length > 0;
}

function isIgnorableDuplicateError(err: unknown): boolean {
	if (!err || typeof err !== 'object') return false;
	const code = (err as { code?: string }).code;
	return typeof code === 'string' && DUPLICATE_OBJECT_SQLSTATES.has(code);
}

function loadMigrationFiles(migrationsDir: string): string[] {
	if (!fs.existsSync(migrationsDir)) {
		throw new Error(
			`PostgreSQL migrations directory not found at ${migrationsDir}. Ensure migrations-pg/ is bundled.`
		);
	}
	return fs
		.readdirSync(migrationsDir)
		.filter((f) => f.endsWith('.sql'))
		.sort();
}

/**
 * Applies all SQL migrations in `migrations-pg/` transactionally onto an embedded PGlite instance.
 * Each file executes inside `BEGIN ... COMMIT` (or `SAVEPOINT` per statement for duplicate-DDL tolerance)
 * so partial failures cleanly roll back without leaving half-applied migrations.
 */
export async function applyPgliteMigrations(
	client: PGlite,
	options: { silent?: boolean; migrationsDir?: string } = {}
): Promise<void> {
	const migrationsDir = options.migrationsDir || path.resolve(process.cwd(), 'migrations-pg');
	const files = loadMigrationFiles(migrationsDir);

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

		await client.exec('BEGIN;');
		try {
			let idx = 0;
			for (const rawStmt of statements) {
				if (!hasExecutableSql(rawStmt)) continue;
				const sp = `sp_mig_${idx++}`;
				await client.exec(`SAVEPOINT ${sp};`);
				try {
					await client.exec(rawStmt.trim());
					await client.exec(`RELEASE SAVEPOINT ${sp};`);
				} catch (err: unknown) {
					await client.exec(`ROLLBACK TO SAVEPOINT ${sp};`);
					await client.exec(`RELEASE SAVEPOINT ${sp};`);
					if (!isIgnorableDuplicateError(err)) {
						throw err;
					}
				}
			}

			await client.query(
				`INSERT INTO "_pglite_migrations" ("filename") VALUES ($1) ON CONFLICT DO NOTHING;`,
				[file]
			);
			await client.exec('COMMIT;');
		} catch (err: unknown) {
			await client.exec('ROLLBACK;').catch(() => {});
			const msg = err instanceof Error ? err.message : String(err);
			throw new Error(`Migration failed in ${file}: ${msg}`, { cause: err });
		}
	}
}

/**
 * Applies all SQL migrations in `migrations-pg/` transactionally onto an external PostgreSQL database
 * using an advisory transaction lock so concurrent container startups never race.
 */
export async function applyPostgresMigrations(
	sqlClient: ReturnType<typeof postgres>,
	options: { silent?: boolean; migrationsDir?: string } = {}
): Promise<void> {
	const migrationsDir = options.migrationsDir || path.resolve(process.cwd(), 'migrations-pg');
	const files = loadMigrationFiles(migrationsDir);

	await sqlClient.unsafe(`
		CREATE TABLE IF NOT EXISTS "_pglite_migrations" (
			"filename" text PRIMARY KEY,
			"applied_at" timestamptz NOT NULL DEFAULT now()
		);
	`);

	const appliedRows = await sqlClient<{ filename: string }[]>`
		SELECT "filename" FROM "_pglite_migrations"
	`;
	const appliedSet = new Set(appliedRows.map((r) => r.filename));
	const pendingFiles = files.filter((f) => !appliedSet.has(f));

	if (pendingFiles.length === 0) {
		if (!options.silent) {
			console.log('External PostgreSQL schema is already up to date.');
		}
		return;
	}

	if (!options.silent) {
		console.log(
			`Applying ${pendingFiles.length} PostgreSQL migration(s) on external PostgreSQL...`
		);
	}

	for (const file of pendingFiles) {
		const filePath = path.join(migrationsDir, file);
		const sqlContent = fs.readFileSync(filePath, 'utf-8');
		const statements = sqlContent.split('--> statement-breakpoint');

		await sqlClient.begin(async (tx) => {
			await tx.unsafe('SELECT pg_advisory_xact_lock(74829104);');
			const already = await tx.unsafe<{ filename: string }[]>(
				`SELECT "filename" FROM "_pglite_migrations" WHERE "filename" = $1`,
				[file]
			);
			if (already.length > 0) return;

			let idx = 0;
			for (const rawStmt of statements) {
				if (!hasExecutableSql(rawStmt)) continue;
				const sp = `sp_mig_${idx++}`;
				await tx.unsafe(`SAVEPOINT ${sp};`);
				try {
					await tx.unsafe(rawStmt.trim());
					await tx.unsafe(`RELEASE SAVEPOINT ${sp};`);
				} catch (err: unknown) {
					await tx.unsafe(`ROLLBACK TO SAVEPOINT ${sp};`);
					await tx.unsafe(`RELEASE SAVEPOINT ${sp};`);
					if (!isIgnorableDuplicateError(err)) {
						const msg = err instanceof Error ? err.message : String(err);
						throw new Error(`Migration failed in ${file}: ${msg}`, { cause: err });
					}
				}
			}

			await tx.unsafe(
				`INSERT INTO "_pglite_migrations" ("filename") VALUES ($1) ON CONFLICT DO NOTHING;`,
				[file]
			);
		});
	}
}
