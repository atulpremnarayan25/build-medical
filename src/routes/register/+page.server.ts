import type { Actions, PageServerLoad } from './$types';
import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import { usersTable, storesTable } from '$lib/server/db/schema.js';
import { createSession, hashPassword } from '$lib/server/auth/index.js';
import { logSyncOutbox } from '$lib/server/db/sync/outbox.js';
import { logAudit } from '$lib/server/audit.js';
import { eq } from 'drizzle-orm';

const RESERVED_STORE_SLUGS = new Set([
	'admin',
	'api',
	'app',
	'auth',
	'backups',
	'customers',
	'dashboard',
	'health',
	'inventory',
	'login',
	'logout',
	'payments',
	'public',
	'purchases',
	'register',
	'reports',
	'returns',
	'sales',
	'settings',
	'shop',
	'static',
	'storefront',
	'suppliers',
	'sync',
	'users',
	'_app'
]);

const registerAttempts = new Map<string, { count: number; firstAttempt: number }>();
const REG_WINDOW_MS = 60 * 1000;
const MAX_REG_PER_WINDOW = 10;
const MAX_REG_MAP_SIZE = 1000;

function isRegistrationRateLimited(ip: string): boolean {
	if (ip === 'local') return false;
	const now = Date.now();
	if (registerAttempts.size >= MAX_REG_MAP_SIZE) {
		for (const [k, v] of registerAttempts.entries()) {
			if (now - v.firstAttempt > REG_WINDOW_MS) registerAttempts.delete(k);
		}
		while (registerAttempts.size >= MAX_REG_MAP_SIZE) {
			const oldest = registerAttempts.keys().next().value;
			if (oldest === undefined) break;
			registerAttempts.delete(oldest);
		}
	}
	const rec = registerAttempts.get(ip);
	if (!rec || now - rec.firstAttempt > REG_WINDOW_MS) {
		registerAttempts.set(ip, { count: 1, firstAttempt: now });
		return false;
	}
	if (rec.count >= MAX_REG_PER_WINDOW) return true;
	rec.count += 1;
	return false;
}

function shouldUseSecureCookie(request: Request | undefined, url: URL | undefined): boolean {
	if (process.env.COOKIE_SECURE === 'false') return false;
	if (process.env.COOKIE_SECURE === 'true') return true;
	const requestProtocol =
		url?.protocol ?? (request?.url ? new URL(request.url, 'http://localhost').protocol : '');
	if (requestProtocol === 'https:') return true;
	if (process.env.PROTOCOL_HEADER) {
		return (
			request?.headers?.get(process.env.PROTOCOL_HEADER)?.split(',')[0].trim().toLowerCase() ===
			'https'
		);
	}
	return false;
}

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) {
		throw redirect(302, '/dashboard');
	}
};

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		if (process.env.DISABLE_PUBLIC_REGISTRATION === 'true') {
			return fail(403, {
				error:
					'Self-serve store registration is disabled on this server. Contact the administrator.'
			});
		}

		let clientIp = 'local';
		try {
			if (typeof getClientAddress === 'function') {
				clientIp = getClientAddress();
			}
		} catch {
			clientIp = 'local';
		}

		if (isRegistrationRateLimited(clientIp)) {
			return fail(429, {
				error: 'Too many registration attempts. Please wait a minute before trying again.'
			});
		}

		const data = await request.formData();
		const storeName = data.get('storeName');
		const storeSlugRaw = data.get('storeSlug');
		const name = data.get('name');
		const usernameRaw = data.get('username');
		const password = data.get('password');
		const confirmPassword = data.get('confirmPassword');
		const invoicePrefixRaw = data.get('invoicePrefix');

		if (
			typeof name !== 'string' ||
			typeof usernameRaw !== 'string' ||
			typeof password !== 'string' ||
			typeof confirmPassword !== 'string' ||
			!name.trim() ||
			!usernameRaw.trim() ||
			!password
		) {
			return fail(400, { error: 'Please fill in all required fields.' });
		}

		if (name.trim().length > 100) {
			return fail(400, { error: 'Owner name must be 100 characters or fewer.' });
		}

		const username = usernameRaw.trim().toLowerCase();
		if (!/^[a-z0-9_.-]{3,50}$/.test(username)) {
			return fail(400, {
				error:
					'Username must be 3–50 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
			});
		}

		if (typeof storeName !== 'string' || !storeName.trim() || storeName.trim().length > 120) {
			return fail(400, { error: 'Pharmacy / Store name is required (max 120 characters).' });
		}

		// Slug resolution: use provided slug or derive from store name
		const storeSlug =
			typeof storeSlugRaw === 'string' && storeSlugRaw.trim()
				? storeSlugRaw.trim().toLowerCase()
				: storeName
						.toLowerCase()
						.trim()
						.replace(/[^a-z0-9]+/g, '-')
						.replace(/^-+|-+$/g, '');

		const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
		if (!slugRegex.test(storeSlug) || storeSlug.length < 2 || storeSlug.length > 60) {
			return fail(400, {
				error:
					'Store URL slug must be 2–60 characters and contain only lowercase letters, numbers, and hyphens (e.g. rk or rk-pharmacy).'
			});
		}

		if (RESERVED_STORE_SLUGS.has(storeSlug)) {
			return fail(400, {
				error: `The store URL slug "${storeSlug}" is reserved. Please choose another.`
			});
		}

		if (password !== confirmPassword) {
			return fail(400, { error: 'Passwords do not match.' });
		}

		if (password.length < 8) {
			return fail(400, { error: 'Password must be at least 8 characters long.' });
		}

		if (Buffer.byteLength(password, 'utf8') > 72) {
			return fail(400, { error: 'Password must not exceed 72 UTF-8 bytes.' });
		}

		const rawPrefix =
			typeof invoicePrefixRaw === 'string' && invoicePrefixRaw.trim()
				? invoicePrefixRaw.trim().toUpperCase()
				: storeSlug
						.replace(/[^a-z0-9]/gi, '')
						.substring(0, 4)
						.toUpperCase() || 'INV';

		if (!/^[A-Z0-9-]{1,10}$/.test(rawPrefix)) {
			return fail(400, {
				error: 'Invoice prefix must be 1–10 uppercase letters, digits, or hyphens (e.g. INV or RK).'
			});
		}

		// Check if store slug is already registered
		const existingStore = await db
			.select({ id: storesTable.id })
			.from(storesTable)
			.where(eq(storesTable.slug, storeSlug))
			.limit(1);

		if (existingStore.length > 0) {
			return fail(400, {
				error: `The store URL slug "${storeSlug}" is already taken. Please choose another.`
			});
		}

		// Check if username is already taken
		const existingUser = await db
			.select({ id: usersTable.id })
			.from(usersTable)
			.where(eq(usersTable.username, username))
			.limit(1);

		if (existingUser.length > 0) {
			return fail(400, {
				error: `Username "${username}" is already registered. Please choose another username.`
			});
		}

		const passwordHash = await hashPassword(password);

		let user: { id: string };
		try {
			const result = await db.transaction(async (tx) => {
				const [store] = await tx
					.insert(storesTable)
					.values({
						name: storeName.trim(),
						slug: storeSlug,
						invoicePrefix: rawPrefix,
						isActive: true
					})
					.returning();

				const [createdUser] = await tx
					.insert(usersTable)
					.values({
						storeId: store.id,
						username,
						passwordHash,
						name: name.trim(),
						role: 'owner_admin',
						isActive: true
					})
					.returning();

				await logSyncOutbox(tx, 'stores', store.id, 'insert', store, store.id);
				const { passwordHash: _redactedHash, ...safeUserPayload } = createdUser;
				void _redactedHash;
				await logSyncOutbox(tx, 'users', createdUser.id, 'insert', safeUserPayload, store.id);
				await logAudit(tx, {
					storeId: store.id,
					entityType: 'store',
					entityId: store.id,
					action: 'create',
					performedBy: createdUser.id,
					afterValue: {
						name: store.name,
						slug: store.slug,
						invoicePrefix: store.invoicePrefix,
						ownerUsername: createdUser.username
					}
				});

				return { store, user: { id: createdUser.id } };
			});
			user = result.user;
		} catch (err: unknown) {
			if ((err as { code?: string })?.code === '23505') {
				return fail(409, {
					error: 'That store URL slug or username was just registered. Please choose another.'
				});
			}
			throw err;
		}

		const sessionId = await createSession(user.id);
		const isSecure = shouldUseSecureCookie(request, url);

		cookies.set('sessionId', sessionId, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: isSecure,
			maxAge: 60 * 60 * 24 * 7 // 7 days
		});

		throw redirect(302, '/dashboard');
	}
};
