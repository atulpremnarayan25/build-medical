import 'dotenv/config';
import { drizzle as drizzlePg, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import postgres from 'postgres';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.js';
import { applyPgliteMigrations } from './pgliteMigrations.js';

export type AppDatabase = PostgresJsDatabase<typeof schema>;

declare global {
	var __mederp_pglite_client__: PGlite | undefined;
	var __mederp_db_instance__: AppDatabase | undefined;
	var __mederp_using_pglite__: boolean | undefined;
	var __mederp_lock_path__: string | undefined;
	var __mederp_exit_hook_registered__: boolean | undefined;
}

function isProcessAlive(pid: number): boolean {
	if (!Number.isInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err: unknown) {
		const code = (err as NodeJS.ErrnoException)?.code;
		return code === 'EPERM';
	}
}

function acquirePgliteLock(dataDir: string): void {
	const lockPath = path.join(dataDir, '.mederp.lock');
	if (globalThis.__mederp_lock_path__ === lockPath) return;

	if (fs.existsSync(lockPath)) {
		try {
			const raw = fs.readFileSync(lockPath, 'utf-8').trim();
			const existingPid = Number(raw);
			if (existingPid !== process.pid && isProcessAlive(existingPid)) {
				throw new Error(
					`Embedded PGlite directory (${dataDir}) is currently locked by running MedStock server PID ${existingPid}. ` +
						`Use the running server's UI/API (e.g. /settings backups) or stop the server before running standalone PGlite CLI commands.`
				);
			}
			fs.unlinkSync(lockPath);
		} catch (err: unknown) {
			if (err instanceof Error && err.message.includes('currently locked by running')) {
				throw err;
			}
		}
	}

	try {
		fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx', mode: 0o600 });
	} catch {
		fs.writeFileSync(lockPath, String(process.pid), { mode: 0o600 });
	}

	globalThis.__mederp_lock_path__ = lockPath;

	if (!globalThis.__mederp_exit_hook_registered__) {
		globalThis.__mederp_exit_hook_registered__ = true;
		const cleanup = () => {
			const lp = globalThis.__mederp_lock_path__;
			if (!lp) return;
			try {
				if (fs.existsSync(lp) && fs.readFileSync(lp, 'utf-8').trim() === String(process.pid)) {
					fs.unlinkSync(lp);
				}
			} catch {
				// Best-effort lock cleanup on exit
			}
		};
		process.on('exit', cleanup);
	}
}

/**
 * Normalizes `drizzle-orm/pglite`'s `.execute()` return value (`{ rows, fields }`)
 * into an Array-like object that ALSO exposes `.rows` and `.fields`, matching
 * `drizzle-orm/postgres-js`'s `RowList` (`const [row] = await db.execute(...)`).
 */
function normalizePgliteExecutor<
	T extends {
		execute?: (...args: any[]) => Promise<any>;
		transaction?: (...args: any[]) => Promise<any>;
	}
>(target: T): T {
	if (typeof target.execute === 'function') {
		const origExecute = target.execute.bind(target);
		target.execute = async (...args: any[]) => {
			const res = await origExecute(...args);
			if (res && !Array.isArray(res) && Array.isArray(res.rows)) {
				return Object.assign([...res.rows], res);
			}
			return res;
		};
	}

	if (typeof target.transaction === 'function') {
		const origTx = target.transaction.bind(target);
		target.transaction = async (cb: (tx: any) => Promise<any>, config?: any) => {
			return origTx(async (tx: any) => {
				normalizePgliteExecutor(tx);
				return cb(tx);
			}, config);
		};
	}

	return target;
}

function isViteBuildPhase(): boolean {
	if (process.env.VITEST) return false;
	if (process.env.npm_lifecycle_event === 'build') return true;
	return (
		process.argv.some((arg) => arg.includes('vite')) && process.argv.some((arg) => arg === 'build')
	);
}

export function shouldUseExternalPostgres(): boolean {
	const configuredUrl = process.env.DATABASE_URL?.trim();
	const forcePglite = process.env.USE_PGLITE === 'true';
	return Boolean(configuredUrl) && !forcePglite;
}

async function initializeDatabase(): Promise<AppDatabase> {
	if (globalThis.__mederp_db_instance__) {
		return globalThis.__mederp_db_instance__;
	}

	const configuredUrl = process.env.DATABASE_URL?.trim();
	if (shouldUseExternalPostgres() && configuredUrl) {
		const client = postgres(configuredUrl, {
			max: Number(process.env.DB_POOL_MAX) || (process.env.NODE_ENV === 'production' ? 20 : 10),
			idle_timeout: Number(process.env.DB_IDLE_TIMEOUT) || 20,
			connect_timeout: Number(process.env.DB_CONNECT_TIMEOUT) || 10,
			max_lifetime: 60 * 30,
			onnotice: () => {}
		});

		globalThis.__mederp_db_instance__ = drizzlePg(client, { schema });
		globalThis.__mederp_using_pglite__ = false;
		return globalThis.__mederp_db_instance__;
	}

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
			acquirePgliteLock(dataDir);
			pglite = await PGlite.create({
				dataDir,
				extensions: { pg_trgm }
			});
		}
		globalThis.__mederp_pglite_client__ = pglite;
	}

	await applyPgliteMigrations(pglite, { silent: isTestEnv });

	const wrapped = normalizePgliteExecutor(drizzlePglite(pglite, { schema }));
	globalThis.__mederp_db_instance__ = wrapped as unknown as AppDatabase;
	globalThis.__mederp_using_pglite__ = true;
	return globalThis.__mederp_db_instance__;
}

if (!isViteBuildPhase()) {
	await initializeDatabase();
}

export const db: AppDatabase =
	globalThis.__mederp_db_instance__ ??
	(new Proxy({} as AppDatabase, {
		get(_target, prop) {
			const inst = globalThis.__mederp_db_instance__;
			if (!inst) {
				throw new Error(
					`Database accessed (${String(prop)}) during static build phase before runtime initialization.`
				);
			}
			const val = Reflect.get(inst, prop);
			return typeof val === 'function' ? val.bind(inst) : val;
		}
	}) as AppDatabase);

export function isUsingPgliteMode(): boolean {
	if (typeof globalThis.__mederp_using_pglite__ === 'boolean') {
		return globalThis.__mederp_using_pglite__;
	}
	return !shouldUseExternalPostgres();
}

export const isUsingPglite: boolean = isUsingPgliteMode();

export function getPgliteClient(): PGlite | undefined {
	return globalThis.__mederp_pglite_client__;
}

export { initializeDatabase };
