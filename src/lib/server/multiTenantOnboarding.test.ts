import { describe, it, expect, afterAll } from 'vitest';
import { db } from '$lib/server/db/index.js';
import {
	storesTable,
	usersTable,
	sessionsTable,
	auditLogTable,
	syncOutboxTable
} from '$lib/server/db/schema.js';
import { actions } from '../../routes/register/+page.server.js';
import { POST as updateSettings } from '../../routes/api/settings/+server.js';
import { eq, inArray } from 'drizzle-orm';

describe('Phase 4: Multi-Store Onboarding & Settings Management', () => {
	const runId = Math.random().toString(36).substring(2, 8);
	const slugRK = `rk-reg-${runId}`;
	const slugNP = `np-reg-${runId}`;

	const createdStoreSlugs: string[] = [];

	afterAll(async () => {
		if (createdStoreSlugs.length > 0) {
			const stores = await db
				.select({ id: storesTable.id })
				.from(storesTable)
				.where(inArray(storesTable.slug, createdStoreSlugs));
			const storeIds = stores.map((s) => s.id);
			if (storeIds.length > 0) {
				const users = await db
					.select({ id: usersTable.id })
					.from(usersTable)
					.where(inArray(usersTable.storeId, storeIds));
				const userIds = users.map((u) => u.id);
				await db.delete(auditLogTable).where(inArray(auditLogTable.storeId, storeIds));
				await db.delete(syncOutboxTable).where(inArray(syncOutboxTable.storeId, storeIds));
				if (userIds.length > 0) {
					await db.delete(auditLogTable).where(inArray(auditLogTable.performedBy, userIds));
					await db.delete(sessionsTable).where(inArray(sessionsTable.userId, userIds));
					await db.delete(usersTable).where(inArray(usersTable.id, userIds));
				}
				await db.delete(storesTable).where(inArray(storesTable.id, storeIds));
			}
		}
	});

	it('should successfully register Store "RK" with unique slug and owner account', async () => {
		createdStoreSlugs.push(slugRK);

		const formData = new FormData();
		formData.append('storeName', 'RK Medical Store');
		formData.append('storeSlug', slugRK);
		formData.append('invoicePrefix', 'RK');
		formData.append('name', 'Ramesh Kumar');
		formData.append('username', `ramesh_${runId}`);
		formData.append('password', 'ValidPass123!');
		formData.append('confirmPassword', 'ValidPass123!');

		let cookieVal = '';
		const mockCookies: any = {
			set: (_k: string, v: string) => {
				cookieVal = v;
			}
		};

		let redirectUrl = '';
		try {
			await (actions as any).default({
				request: {
					formData: async () => formData
				},
				cookies: mockCookies
			});
		} catch (err: any) {
			if (err?.status === 302) {
				redirectUrl = err.location;
			} else {
				throw err;
			}
		}

		expect(redirectUrl).toBe('/dashboard');
		expect(cookieVal).toBeTruthy();

		// Verify store exists in DB
		const [store] = await db.select().from(storesTable).where(eq(storesTable.slug, slugRK));
		expect(store).toBeDefined();
		expect(store.name).toBe('RK Medical Store');
		expect(store.invoicePrefix).toBe('RK');

		// Verify owner user exists
		const [user] = await db
			.select()
			.from(usersTable)
			.where(eq(usersTable.username, `ramesh_${runId}`));
		expect(user).toBeDefined();
		expect(user.storeId).toBe(store.id);
		expect(user.role).toBe('owner_admin');
	});

	it('should successfully register Store "NP" independently without conflict', async () => {
		createdStoreSlugs.push(slugNP);

		const formData = new FormData();
		formData.append('storeName', 'NP Pharmacy');
		formData.append('storeSlug', slugNP);
		formData.append('name', 'Narendra Patel');
		formData.append('username', `narendra_${runId}`);
		formData.append('password', 'ValidPass123!');
		formData.append('confirmPassword', 'ValidPass123!');

		let redirectUrl = '';
		try {
			await (actions as any).default({
				request: {
					formData: async () => formData
				},
				cookies: { set: () => {} }
			});
		} catch (err: any) {
			if (err?.status === 302) {
				redirectUrl = err.location;
			} else {
				throw err;
			}
		}

		expect(redirectUrl).toBe('/dashboard');

		const [store] = await db.select().from(storesTable).where(eq(storesTable.slug, slugNP));
		expect(store).toBeDefined();
		expect(store.name).toBe('NP Pharmacy');
	});

	it('should reject registration when store slug is already taken', async () => {
		const formData = new FormData();
		formData.append('storeName', 'Duplicate RK');
		formData.append('storeSlug', slugRK); // Already used above!
		formData.append('name', 'Another Person');
		formData.append('username', `another_${runId}`);
		formData.append('password', 'ValidPass123!');
		formData.append('confirmPassword', 'ValidPass123!');

		const res = await (actions as any).default({
			request: {
				formData: async () => formData
			},
			cookies: { set: () => {} }
		});

		expect(res.status).toBe(400);
		expect(res.data.error).toContain('already taken');
	});

	it('should reject registration with invalid slug characters', async () => {
		const formData = new FormData();
		formData.append('storeName', 'Bad Slug Pharmacy');
		formData.append('storeSlug', 'INVALID SLUG!@#');
		formData.append('name', 'Bad Person');
		formData.append('username', `bad_${runId}`);
		formData.append('password', 'ValidPass123!');
		formData.append('confirmPassword', 'ValidPass123!');

		const res = await (actions as any).default({
			request: {
				formData: async () => formData
			},
			cookies: { set: () => {} }
		});

		expect(res.status).toBe(400);
		expect(res.data.error).toContain('lowercase letters, numbers, and hyphens');
	});

	it('should allow updating store settings including slug and description via /api/settings', async () => {
		const [store] = await db.select().from(storesTable).where(eq(storesTable.slug, slugRK));
		const [user] = await db.select().from(usersTable).where(eq(usersTable.storeId, store.id));

		const updatedSlug = `${slugRK}-updated`;
		createdStoreSlugs.push(updatedSlug);

		const req: any = {
			locals: { user },
			request: {
				json: async () => ({
					slug: updatedSlug,
					description: 'Best local pharmacy in town with 24x7 delivery',
					phone: '9876543210'
				})
			}
		};

		const res = await updateSettings(req);
		expect(res.status).toBe(200);
		const body = await res.json();
		expect(body.data.slug).toBe(updatedSlug);
		expect(body.data.description).toBe('Best local pharmacy in town with 24x7 delivery');

		// Verify conflict when trying to update to Store NP's slug
		const conflictReq: any = {
			locals: { user },
			request: {
				json: async () => ({
					slug: slugNP
				})
			}
		};

		const conflictRes = await updateSettings(conflictReq);
		expect(conflictRes.status).toBe(409);
	});
});
