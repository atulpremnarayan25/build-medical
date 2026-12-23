import type { Actions, PageServerLoad } from './$types';
import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db/index.js';
import { usersTable, storesTable } from '$lib/server/db/schema.js';
import { createSession, hashPassword } from '$lib/server/auth/index.js';
import { eq } from 'drizzle-orm';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) {
		throw redirect(302, '/dashboard');
	}
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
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

		const username = usernameRaw.trim().toLowerCase();

		if (typeof storeName !== 'string' || !storeName.trim()) {
			return fail(400, { error: 'Pharmacy / Store name is required.' });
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
		if (!slugRegex.test(storeSlug) || storeSlug.length < 2) {
			return fail(400, {
				error:
					'Store URL slug must be at least 2 characters and contain only lowercase letters, numbers, and hyphens (e.g. rk or rk-pharmacy).'
			});
		}

		if (password !== confirmPassword) {
			return fail(400, { error: 'Passwords do not match.' });
		}

		if (password.length < 8) {
			return fail(400, { error: 'Password must be at least 8 characters long.' });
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

		// Check if username is already taken (case-insensitive via lowercase normalization)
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

		const prefix =
			typeof invoicePrefixRaw === 'string' && invoicePrefixRaw.trim()
				? invoicePrefixRaw.trim().toUpperCase()
				: storeSlug.substring(0, 4).toUpperCase();

		const passwordHash = await hashPassword(password);

		let user: { id: string };
		try {
			const result = await db.transaction(async (tx) => {
				const [store] = await tx
					.insert(storesTable)
					.values({
						name: storeName.trim(),
						slug: storeSlug,
						invoicePrefix: prefix,
						isActive: true
					})
					.returning({ id: storesTable.id });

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
					.returning({ id: usersTable.id });

				return { store, user: createdUser };
			});
			user = result.user;
		} catch (err: any) {
			if (err?.code === '23505') {
				return fail(409, {
					error: 'That store URL slug or username was just registered. Please choose another.'
				});
			}
			throw err;
		}

		const sessionId = await createSession(user.id);
		const requestProtocol =
			url?.protocol ?? (request?.url ? new URL(request.url, 'http://localhost').protocol : '');
		const isSecure =
			requestProtocol === 'https:' ||
			request?.headers?.get('x-forwarded-proto')?.split(',')[0].trim() === 'https' ||
			process.env.COOKIE_SECURE === 'true';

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
