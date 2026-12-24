import type { Actions, PageServerLoad } from './$types';
import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import { storesTable, usersTable } from '$lib/server/db/schema.js';
import { createSession, verifyPassword, purgeExpiredSessions } from '$lib/server/auth/index.js';
import { eq } from 'drizzle-orm';

// Precomputed dummy bcrypt hash so missing/inactive accounts take comparable time
const DUMMY_PASSWORD_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8u1q2M8X9J2J8h8b1s7r9l3p4q5r6e';

interface RateLimitRecord {
	count: number;
	firstAttempt: number;
}

// Bounded in-memory sliding-window rate limiter (per client IP + username)
const loginAttempts = new Map<string, RateLimitRecord>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60 * 1000; // 60 seconds
const MAX_RATE_LIMIT_ENTRIES = 2000;

function isRateLimited(key: string): boolean {
	const now = Date.now();
	const record = loginAttempts.get(key);
	if (!record) return false;

	if (now - record.firstAttempt > WINDOW_MS) {
		loginAttempts.delete(key);
		return false;
	}

	return record.count >= MAX_ATTEMPTS;
}

function recordFailure(key: string) {
	const now = Date.now();
	if (loginAttempts.size >= MAX_RATE_LIMIT_ENTRIES) {
		for (const [k, v] of loginAttempts.entries()) {
			if (now - v.firstAttempt > WINDOW_MS) loginAttempts.delete(k);
		}
		// Hard cap eviction if spray occurs within a single window
		while (loginAttempts.size >= MAX_RATE_LIMIT_ENTRIES) {
			const oldestKey = loginAttempts.keys().next().value;
			if (oldestKey === undefined) break;
			loginAttempts.delete(oldestKey);
		}
	}
	const record = loginAttempts.get(key);
	if (!record || now - record.firstAttempt > WINDOW_MS) {
		loginAttempts.set(key, { count: 1, firstAttempt: now });
	} else {
		record.count += 1;
	}
}

function resetFailure(key: string) {
	loginAttempts.delete(key);
}

function resolveSafeRedirect(raw: string | null | undefined): string {
	if (!raw) return '/dashboard';
	const trimmed = raw.trim();
	if (
		!trimmed.startsWith('/') ||
		trimmed.startsWith('//') ||
		trimmed.includes('\\') ||
		trimmed.startsWith('/login') ||
		trimmed.startsWith('/register')
	) {
		return '/dashboard';
	}
	return trimmed;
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

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.user) {
		throw redirect(302, resolveSafeRedirect(url.searchParams.get('redirectTo')));
	}
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress, url }) => {
		const data = await request.formData();
		const username = data.get('username');
		const password = data.get('password');

		if (
			typeof username !== 'string' ||
			typeof password !== 'string' ||
			username.length > 100 ||
			Buffer.byteLength(password, 'utf8') > 72
		) {
			return fail(400, { error: 'Invalid username or password' });
		}

		let clientIp: string;
		try {
			clientIp = getClientAddress();
		} catch {
			clientIp = 'local';
		}
		const normalizedUser = username.trim().toLowerCase();
		const rateLimitKey = `${clientIp}:${normalizedUser}`;

		if (isRateLimited(rateLimitKey)) {
			return fail(429, {
				error: 'Too many failed login attempts. Please wait 60 seconds before trying again.'
			});
		}

		const rows = await db
			.select({
				id: usersTable.id,
				passwordHash: usersTable.passwordHash,
				isActive: usersTable.isActive,
				storeIsActive: storesTable.isActive
			})
			.from(usersTable)
			.innerJoin(storesTable, eq(usersTable.storeId, storesTable.id))
			.where(eq(usersTable.username, normalizedUser))
			.limit(1);
		const user = rows[0];

		if (!user || !user.isActive || !user.storeIsActive) {
			await verifyPassword(password, DUMMY_PASSWORD_HASH).catch(() => false);
			recordFailure(rateLimitKey);
			return fail(400, { error: 'Invalid username or password' });
		}

		const valid = await verifyPassword(password, user.passwordHash);
		if (!valid) {
			recordFailure(rateLimitKey);
			return fail(400, { error: 'Invalid username or password' });
		}

		resetFailure(rateLimitKey);
		await purgeExpiredSessions().catch(() => {});

		const sessionId = await createSession(user.id);
		const isSecure = shouldUseSecureCookie(request, url);

		cookies.set('sessionId', sessionId, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: isSecure,
			maxAge: 60 * 60 * 24 * 7 // 7 days
		});

		const destination = resolveSafeRedirect(
			(typeof data.get('redirectTo') === 'string' ? (data.get('redirectTo') as string) : null) ??
				url?.searchParams?.get('redirectTo')
		);
		throw redirect(302, destination);
	}
};
