import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { once } from 'events';
import { getPgliteClient, initializeDatabase, isUsingPgliteMode } from '../db/index.js';

export interface BackupMeta {
	filename: string;
	path: string;
	sizeBytes: number;
	sizeFormatted: string;
	createdAt: Date;
}

export interface BackupResult {
	success: boolean;
	backup: BackupMeta;
	purgedFiles: string[];
	totalRemaining: number;
}

export interface RestoreResult {
	success: boolean;
	restoredFile: string;
	message: string;
}

const DEFAULT_BACKUPS_DIR = path.resolve('backups');
const BACKUP_PREFIX = 'medstock_backup_';
const MAX_BACKUP_RETENTION = 30;

// PostgreSQL OIDs for type-accurate literal formatting
const PG_OID_BYTEA = 17;
const PG_OID_JSON = 114;
const PG_OID_JSONB = 3802;

// Topological FK priority order; any newer public tables are appended automatically.
// Note: `sessions` is intentionally excluded so ephemeral bearer session tokens are never leaked to disk.
const TABLE_TOPOLOGICAL_PRIORITY = [
	'stores',
	'users',
	'settings',
	'invoice_sequences',
	'suppliers',
	'customers',
	'products',
	'product_units',
	'purchases',
	'batches',
	'purchase_items',
	'sales',
	'sale_items',
	'payments',
	'returns',
	'return_items',
	'batch_stock_events',
	'audit_log',
	'sync_outbox'
] as const;

const EXCLUDED_BACKUP_TABLES = new Set(['_pglite_migrations', '_mederp_migrations', 'sessions']);

function formatBytes(bytes: number): string {
	if (bytes === 0) return '0 B';
	const k = 1024;
	const sizes = ['B', 'KB', 'MB', 'GB'];
	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getDatabaseUrl(): string {
	return (
		process.env.DATABASE_URL ||
		(process.env.NODE_ENV === 'production'
			? (() => {
					throw new Error('DATABASE_URL environment variable is required in production');
				})()
			: 'postgresql://mederp@localhost:5432/mederp')
	);
}

/**
 * Pass PostgreSQL credentials via environment variables so passwords never
 * appear in process argument lists (`ps aux`).
 */
function buildPgEnv(dbUrl: string): NodeJS.ProcessEnv {
	const env: NodeJS.ProcessEnv = { ...process.env };
	try {
		const parsed = new URL(dbUrl);
		if (parsed.hostname) env.PGHOST = parsed.hostname;
		if (parsed.port) env.PGPORT = parsed.port;
		if (parsed.username) env.PGUSER = decodeURIComponent(parsed.username);
		if (parsed.password) {
			env.PGPASSWORD = decodeURIComponent(parsed.password);
		} else {
			delete env.PGPASSWORD;
		}
		const dbName = parsed.pathname.replace(/^\//, '');
		if (dbName) env.PGDATABASE = decodeURIComponent(dbName);
		const sslMode = parsed.searchParams.get('sslmode');
		if (sslMode) env.PGSSLMODE = sslMode;
		const hostParam = parsed.searchParams.get('host');
		if (hostParam) env.PGHOST = hostParam;
	} catch {
		// Fall back to existing PG* environment variables
	}
	return env;
}

function assertInsideDirectory(filePath: string, baseDir: string): string {
	const resolvedBase = path.resolve(baseDir);
	const resolvedTarget = path.resolve(filePath);
	if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
		throw new Error('Invalid backup path: outside backups directory');
	}
	return resolvedTarget;
}

function removeFileIfExists(filePath: string) {
	try {
		if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
	} catch {
		// Best-effort cleanup
	}
}

export function getBackupsDirectory(): string {
	if (!fs.existsSync(DEFAULT_BACKUPS_DIR)) {
		fs.mkdirSync(DEFAULT_BACKUPS_DIR, { recursive: true });
	}
	return DEFAULT_BACKUPS_DIR;
}

/**
 * List all existing valid compressed backups, sorted newest first.
 */
export function listBackups(targetDir = DEFAULT_BACKUPS_DIR): BackupMeta[] {
	if (!fs.existsSync(targetDir)) {
		return [];
	}

	const files = fs.readdirSync(targetDir);
	const backups: BackupMeta[] = [];

	for (const file of files) {
		if (file.startsWith(BACKUP_PREFIX) && file.endsWith('.sql.gz')) {
			const fullPath = path.join(targetDir, file);
			try {
				const stats = fs.statSync(fullPath);
				backups.push({
					filename: file,
					path: fullPath,
					sizeBytes: stats.size,
					sizeFormatted: formatBytes(stats.size),
					createdAt: stats.mtime
				});
			} catch {
				// Ignore read errors
			}
		}
	}

	backups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
	return backups;
}

/**
 * Retain the latest N backups (default: 30) and purge older ones.
 */
export function pruneOldBackups(
	targetDir = DEFAULT_BACKUPS_DIR,
	keepCount = MAX_BACKUP_RETENTION
): string[] {
	const allBackups = listBackups(targetDir);
	const purged: string[] = [];

	if (allBackups.length > keepCount) {
		const toDelete = allBackups.slice(keepCount);
		for (const old of toDelete) {
			try {
				fs.unlinkSync(old.path);
				purged.push(old.filename);
			} catch (err: unknown) {
				const msg = err instanceof Error ? err.message : String(err);
				console.warn(`Failed to delete old backup ${old.filename}:`, msg);
			}
		}
	}

	return purged;
}

function sanitizePgString(raw: string): string {
	return raw.replaceAll('\0', '').replaceAll("'", "''");
}

export function escapeSqlLiteral(val: unknown, dataTypeID?: number): string {
	if (val === null || val === undefined) return 'NULL';

	// JSON / JSONB columns must ALWAYS serialize through JSON.stringify, even when
	// the parsed JS value is a primitive string ("INV"), number (30), boolean (true), or array.
	if (dataTypeID === PG_OID_JSON || dataTypeID === PG_OID_JSONB) {
		const castType = dataTypeID === PG_OID_JSON ? 'json' : 'jsonb';
		const jsonText = JSON.stringify(val) ?? 'null';
		return `'${sanitizePgString(jsonText)}'::${castType}`;
	}

	// Binary bytea columns or Buffer / Uint8Array instances
	if (dataTypeID === PG_OID_BYTEA || val instanceof Uint8Array || Buffer.isBuffer(val)) {
		const buf =
			val instanceof Uint8Array || Buffer.isBuffer(val)
				? Buffer.from(val)
				: Buffer.from(String(val), 'utf-8');
		return `'\\x${buf.toString('hex')}'::bytea`;
	}

	if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';

	if (typeof val === 'bigint') return String(val);

	if (typeof val === 'number') {
		if (!Number.isFinite(val)) return "'NaN'::numeric";
		return String(val);
	}

	if (val instanceof Date) {
		if (Number.isNaN(val.getTime())) return 'NULL';
		return `'${sanitizePgString(val.toISOString())}'`;
	}

	if (Array.isArray(val)) {
		if (val.length === 0) return `'{}'`;
		return `ARRAY[${val.map((item) => escapeSqlLiteral(item)).join(', ')}]`;
	}

	if (typeof val === 'object') {
		return `'${sanitizePgString(JSON.stringify(val) ?? '{}')}'::jsonb`;
	}

	return `'${sanitizePgString(String(val))}'`;
}

async function writeChunk(stream: NodeJS.WritableStream, chunk: string): Promise<void> {
	if (!stream.write(chunk)) {
		await once(stream, 'drain');
	}
}

async function streamPgliteBackupToGzip(fullPath: string): Promise<void> {
	await initializeDatabase();
	const pglite = getPgliteClient();
	if (!pglite) {
		throw new Error('Embedded PGlite client is not initialized');
	}

	const tablesRes = await pglite.query<{ tablename: string }>(`
		SELECT tablename
		FROM pg_catalog.pg_tables
		WHERE schemaname = 'public'
		ORDER BY tablename ASC;
	`);
	const discovered = tablesRes.rows
		.map((r) => r.tablename)
		.filter((t) => !EXCLUDED_BACKUP_TABLES.has(t));

	const priorityIndex = new Map<string, number>(
		TABLE_TOPOLOGICAL_PRIORITY.map((name, idx) => [name, idx])
	);
	discovered.sort((a, b) => {
		const pa = priorityIndex.get(a) ?? Number.MAX_SAFE_INTEGER;
		const pb = priorityIndex.get(b) ?? Number.MAX_SAFE_INTEGER;
		if (pa !== pb) return pa - pb;
		return a.localeCompare(b);
	});

	const gzip = zlib.createGzip({ level: 6 });
	const output = fs.createWriteStream(fullPath, { mode: 0o600 });
	gzip.pipe(output);

	let streamErr: Error | null = null;
	gzip.on('error', (e) => {
		streamErr = e;
	});
	output.on('error', (e) => {
		streamErr = e;
	});

	try {
		await writeChunk(
			gzip,
			[
				'-- MedStock ERP Embedded PostgreSQL (PGlite) Backup Dump',
				`-- Generated at ${new Date().toISOString()}`,
				"SET client_encoding = 'UTF8';",
				'SET standard_conforming_strings = on;',
				''
			].join('\n')
		);

		const migrationsDir = path.resolve(process.cwd(), 'migrations-pg');
		if (fs.existsSync(migrationsDir)) {
			await writeChunk(gzip, '-- Schema Reference DDL\n');
			for (const mf of fs
				.readdirSync(migrationsDir)
				.filter((f) => f.endsWith('.sql'))
				.sort()) {
				const ddl = fs.readFileSync(path.join(migrationsDir, mf), 'utf-8');
				const commented = ddl
					.split('\n')
					.map((line) => `-- [DDL:${mf}] ${line}`)
					.join('\n');
				await writeChunk(gzip, commented + '\n');
			}
			await writeChunk(gzip, '\n');
		}

		await writeChunk(gzip, 'BEGIN;\n');
		if (discovered.length > 0) {
			const truncateList = discovered.map((t) => `"${t.replace(/"/g, '""')}"`).join(', ');
			await writeChunk(gzip, `TRUNCATE TABLE ${truncateList} CASCADE;\n\n`);
		}

		const PAGE_SIZE = 500;
		for (const table of discovered) {
			const quotedTable = `"${table.replace(/"/g, '""')}"`;
			let offset = 0;
			let headerWritten = false;

			while (true) {
				if (streamErr) throw streamErr;
				const res = await pglite.query<Record<string, unknown>>(
					`SELECT * FROM ${quotedTable} LIMIT ${PAGE_SIZE} OFFSET ${offset};`
				);
				if (res.rows.length === 0) break;

				const fields = res.fields;
				const quotedCols = fields.map((f) => `"${f.name.replace(/"/g, '""')}"`).join(', ');

				if (!headerWritten) {
					await writeChunk(gzip, `-- Data for table: ${table}\n`);
					headerWritten = true;
				}

				const batchLines: string[] = [];
				for (const row of res.rows) {
					const values = fields.map((f) => escapeSqlLiteral(row[f.name], f.dataTypeID)).join(', ');
					batchLines.push(`INSERT INTO ${quotedTable} (${quotedCols}) VALUES (${values});`);
				}
				await writeChunk(gzip, batchLines.join('\n') + '\n');

				if (res.rows.length < PAGE_SIZE) break;
				offset += PAGE_SIZE;
			}

			if (headerWritten) {
				await writeChunk(gzip, '\n');
			}
		}

		await writeChunk(gzip, 'COMMIT;\n');
		gzip.end();
		await once(output, 'finish');
		if (streamErr) throw streamErr;
	} catch (err) {
		gzip.destroy();
		output.destroy();
		throw err;
	}
}

async function gunzipFileToString(filePath: string): Promise<string> {
	return new Promise<string>((resolve, reject) => {
		const chunks: Buffer[] = [];
		const input = fs.createReadStream(filePath);
		const gunzip = zlib.createGunzip();

		input.on('error', (e) => reject(new Error(`Backup read error: ${e.message}`)));
		gunzip.on('error', (e) => reject(new Error(`Backup decompression error: ${e.message}`)));
		gunzip.on('data', (chunk: Buffer) => chunks.push(chunk));
		gunzip.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));

		input.pipe(gunzip);
	});
}

/**
 * Create a timestamped, gzip-compressed PostgreSQL database dump
 * into ./backups/medstock_backup_YYYY-MM-DD_HHMM.sql.gz
 */
export async function createBackup(
	targetDir = DEFAULT_BACKUPS_DIR,
	retention = MAX_BACKUP_RETENTION
): Promise<BackupResult> {
	if (!fs.existsSync(targetDir)) {
		fs.mkdirSync(targetDir, { recursive: true });
	}

	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	const baseStamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
	let filename = `${BACKUP_PREFIX}${baseStamp}.sql.gz`;
	if (fs.existsSync(path.join(targetDir, filename))) {
		filename = `${BACKUP_PREFIX}${baseStamp}${pad(now.getSeconds())}_${crypto.randomBytes(2).toString('hex')}.sql.gz`;
	}
	const fullPath = path.join(targetDir, filename);

	if (isUsingPgliteMode()) {
		try {
			await streamPgliteBackupToGzip(fullPath);
			const stats = fs.statSync(fullPath);
			const purged = pruneOldBackups(targetDir, retention);
			const remaining = listBackups(targetDir).length;
			return {
				success: true,
				backup: {
					filename,
					path: fullPath,
					sizeBytes: stats.size,
					sizeFormatted: formatBytes(stats.size),
					createdAt: stats.mtime
				},
				purgedFiles: purged,
				totalRemaining: remaining
			};
		} catch (err) {
			removeFileIfExists(fullPath);
			throw err;
		}
	}

	const dbUrl = getDatabaseUrl();

	return new Promise<BackupResult>((resolve, reject) => {
		const pgDump = spawn(
			'pg_dump',
			['--clean', '--if-exists', '--no-owner', '--no-privileges', '--column-inserts'],
			{ env: buildPgEnv(dbUrl), stdio: ['ignore', 'pipe', 'pipe'] }
		);

		const gzip = zlib.createGzip({ level: 6 });
		const output = fs.createWriteStream(fullPath, { mode: 0o600 });

		let dumpError = '';
		let dumpExitCode: number | null = null;
		let outputFinished = false;
		let settled = false;

		const fail = (err: Error) => {
			if (settled) return;
			settled = true;
			if (!pgDump.killed) pgDump.kill();
			gzip.destroy();
			output.destroy();
			removeFileIfExists(fullPath);
			reject(err);
		};

		const tryComplete = () => {
			if (settled || !outputFinished || dumpExitCode === null) return;
			if (dumpExitCode !== 0) {
				fail(
					new Error(
						`pg_dump exited with code ${dumpExitCode}: ${dumpError.trim() || 'unknown error'}`
					)
				);
				return;
			}
			settled = true;
			try {
				const stats = fs.statSync(fullPath);
				if (stats.size === 0) {
					removeFileIfExists(fullPath);
					reject(new Error('pg_dump produced an empty backup file'));
					return;
				}
				const purged = pruneOldBackups(targetDir, retention);
				const remaining = listBackups(targetDir).length;

				resolve({
					success: true,
					backup: {
						filename,
						path: fullPath,
						sizeBytes: stats.size,
						sizeFormatted: formatBytes(stats.size),
						createdAt: stats.mtime
					},
					purgedFiles: purged,
					totalRemaining: remaining
				});
			} catch (e: unknown) {
				removeFileIfExists(fullPath);
				reject(e);
			}
		};

		pgDump.stderr.on('data', (data) => {
			dumpError += data.toString();
		});

		pgDump.on('error', (err) => {
			fail(new Error(`Failed to spawn pg_dump: ${err.message}`));
		});

		pgDump.on('close', (code) => {
			dumpExitCode = code ?? 1;
			if (dumpExitCode !== 0) {
				output.destroy();
				fail(
					new Error(
						`pg_dump exited with code ${dumpExitCode}: ${dumpError.trim() || 'unknown error'}`
					)
				);
				return;
			}
			tryComplete();
		});

		gzip.on('error', (err) => {
			fail(new Error(`Gzip compression error: ${err.message}`));
		});

		output.on('error', (err) => {
			fail(new Error(`File write error: ${err.message}`));
		});

		output.on('finish', () => {
			outputFinished = true;
			tryComplete();
		});

		pgDump.stdout.pipe(gzip).pipe(output);
	});
}

/**
 * Restore a selected .sql.gz backup file into PostgreSQL / embedded PGlite.
 */
export async function restoreBackup(
	selectedPath?: string,
	databaseUrl?: string,
	baseDir = DEFAULT_BACKUPS_DIR
): Promise<RestoreResult> {
	let backupFile = selectedPath;
	if (!backupFile) {
		const existing = listBackups(baseDir);
		if (existing.length === 0) {
			throw new Error('No backups found in ./backups directory to restore.');
		}
		backupFile = existing[0].path;
	} else {
		backupFile = assertInsideDirectory(backupFile, baseDir);
	}

	if (!fs.existsSync(backupFile)) {
		throw new Error(`Backup file does not exist: ${backupFile}`);
	}

	const filename = path.basename(backupFile);

	if (isUsingPgliteMode() && !databaseUrl) {
		await initializeDatabase();
		const pglite = getPgliteClient();
		if (!pglite) {
			throw new Error('Embedded PGlite client is not initialized');
		}

		const sqlDump = await gunzipFileToString(backupFile);

		if (/^COPY\s+.+\s+FROM\s+stdin;/im.test(sqlDump) || /^\\[a-zA-Z]/m.test(sqlDump)) {
			throw new Error(
				'Incompatible pg_dump COPY/psql meta-command format for embedded PGlite restore. Generate dumps with --column-inserts or restore into standalone PostgreSQL via psql.'
			);
		}

		const hasExplicitTx = /^\s*BEGIN\s*;/im.test(sqlDump);
		if (!hasExplicitTx) {
			await pglite.exec('BEGIN;');
		}
		try {
			await pglite.exec(sqlDump);
			if (!hasExplicitTx) {
				await pglite.exec('COMMIT;');
			}
		} catch (err) {
			// CRITICAL: Always roll back on failure so the shared PGlite connection
			// is never left trapped in SQLSTATE 25P02 (aborted transaction block).
			await pglite.exec('ROLLBACK;').catch(() => {});
			throw err;
		}

		return {
			success: true,
			restoredFile: filename,
			message: `Successfully restored database from ${filename}`
		};
	}

	const dbUrl = databaseUrl || getDatabaseUrl();

	return new Promise<RestoreResult>((resolve, reject) => {
		const psql = spawn('psql', ['-q', '-X', '--single-transaction', '-v', 'ON_ERROR_STOP=1'], {
			env: buildPgEnv(dbUrl),
			stdio: ['pipe', 'ignore', 'pipe']
		});
		const input = fs.createReadStream(backupFile);
		const gunzip = zlib.createGunzip();

		let psqlError = '';
		let settled = false;

		const fail = (err: Error) => {
			if (settled) return;
			settled = true;
			if (!psql.killed) psql.kill();
			input.destroy();
			gunzip.destroy();
			reject(err);
		};

		input.on('error', (err) => fail(new Error(`Backup read error: ${err.message}`)));
		gunzip.on('error', (err) => fail(new Error(`Backup decompression error: ${err.message}`)));
		psql.stdin.on('error', (err) => {
			if ((err as NodeJS.ErrnoException).code !== 'EPIPE') {
				fail(new Error(`psql input error: ${err.message}`));
			}
		});

		psql.stderr.on('data', (chunk) => {
			psqlError += chunk.toString();
		});

		psql.on('error', (err) => {
			fail(new Error(`Failed to spawn psql: ${err.message}`));
		});

		psql.on('close', (code) => {
			if (settled) return;
			settled = true;
			if (code !== 0) {
				reject(
					new Error(`psql restore failed with code ${code}: ${psqlError.trim() || 'unknown error'}`)
				);
				return;
			}
			resolve({
				success: true,
				restoredFile: filename,
				message: `Successfully restored database from ${filename}`
			});
		});

		input.pipe(gunzip).pipe(psql.stdin);
	});
}
