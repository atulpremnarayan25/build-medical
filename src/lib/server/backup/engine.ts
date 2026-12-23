import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { getPgliteClient, isUsingPglite } from '../db/index.js';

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

	// Sort newest first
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
			} catch (err: any) {
				console.warn(`Failed to delete old backup ${old.filename}:`, err.message);
			}
		}
	}

	return purged;
}

const PGLITE_BACKUP_TABLES = [
	'stores',
	'users',
	'sessions',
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

function escapeSqlLiteral(val: unknown): string {
	if (val === null || val === undefined) return 'NULL';
	if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
	if (typeof val === 'number' || typeof val === 'bigint') return String(val);
	if (val instanceof Date) return `'${val.toISOString().replace(/'/g, "''")}'`;
	if (typeof val === 'object') {
		return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
	}
	return `'${String(val).replace(/'/g, "''")}'`;
}

async function dumpPgliteSql(): Promise<string> {
	const pglite = getPgliteClient();
	if (!pglite) {
		throw new Error('Embedded PGlite client is not initialized');
	}

	const lines: string[] = [
		'-- MedStock ERP Embedded PostgreSQL (PGlite) Backup Dump',
		`-- Generated at ${new Date().toISOString()}`,
		"SET client_encoding = 'UTF8';",
		'SET standard_conforming_strings = on;',
		''
	];

	const migrationsDir = path.resolve(process.cwd(), 'migrations-pg');
	if (fs.existsSync(migrationsDir)) {
		lines.push('-- Schema Reference DDL (commented during data snapshot restore)');
		for (const mf of fs
			.readdirSync(migrationsDir)
			.filter((f) => f.endsWith('.sql'))
			.sort()) {
			const ddl = fs.readFileSync(path.join(migrationsDir, mf), 'utf-8');
			for (const ddlLine of ddl.split('\n')) {
				lines.push(`-- [DDL:${mf}] ${ddlLine}`);
			}
		}
		lines.push('');
	}

	lines.push('BEGIN;');
	const truncateList = PGLITE_BACKUP_TABLES.map((t) => `"${t}"`).join(', ');
	lines.push(`TRUNCATE TABLE ${truncateList} CASCADE;`);
	lines.push('');

	for (const table of PGLITE_BACKUP_TABLES) {
		const res = await pglite.query<Record<string, unknown>>(`SELECT * FROM "${table}";`);
		if (res.rows.length === 0) continue;

		const cols = res.fields.map((f) => f.name);
		const quotedCols = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');

		lines.push(`-- Data for table: ${table} (${res.rows.length} rows)`);
		for (const row of res.rows) {
			const values = cols.map((c) => escapeSqlLiteral(row[c])).join(', ');
			lines.push(`INSERT INTO "${table}" (${quotedCols}) VALUES (${values});`);
		}
		lines.push('');
	}

	lines.push('COMMIT;');
	lines.push('');
	return lines.join('\n');
}

/**
 * Create a timestamped, gzip-compressed PostgreSQL database dump
 * into ./backups/medstock_backup_YYYY-MM-DD_HHMMSS_xxxx.sql.gz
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

	if (isUsingPglite) {
		try {
			const sqlDump = await dumpPgliteSql();
			const compressed = zlib.gzipSync(Buffer.from(sqlDump, 'utf-8'), { level: 9 });
			fs.writeFileSync(fullPath, compressed);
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
		const pgDump = spawn('pg_dump', ['--clean', '--if-exists', '--no-owner', '--no-privileges'], {
			env: buildPgEnv(dbUrl),
			stdio: ['ignore', 'pipe', 'pipe']
		});

		const gzip = zlib.createGzip({ level: 9 });
		const output = fs.createWriteStream(fullPath);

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
			} catch (e: any) {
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
 * Restore a selected .sql.gz backup file into PostgreSQL.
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
		backupFile = existing[0].path; // Latest backup
	} else {
		backupFile = assertInsideDirectory(backupFile, baseDir);
	}

	if (!fs.existsSync(backupFile)) {
		throw new Error(`Backup file does not exist: ${backupFile}`);
	}

	const filename = path.basename(backupFile);

	if (isUsingPglite && !databaseUrl) {
		const pglite = getPgliteClient();
		if (!pglite) {
			throw new Error('Embedded PGlite client is not initialized');
		}
		const compressed = fs.readFileSync(backupFile);
		const sqlDump = zlib.gunzipSync(compressed).toString('utf-8');
		await pglite.exec(sqlDump);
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
			// EPIPE happens if psql exits early; let the close handler report stderr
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
