import { db } from '../db/index.js';
import { usersTable, sessionsTable, storesTable } from '../db/schema.js';
import { eq, lt } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';

const SESSION_EXPIRES_IN_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export async function createSession(userId: string) {
	const sessionId = randomBytes(32).toString('hex');
	const expiresAt = new Date(Date.now() + SESSION_EXPIRES_IN_MS);

	await db.insert(sessionsTable).values({
		id: sessionId,
		userId,
		expiresAt
	});

	return sessionId;
}

export async function validateSession(sessionId: string) {
	const [row] = await db
		.select({
			sessionId: sessionsTable.id,
			expiresAt: sessionsTable.expiresAt,
			id: usersTable.id,
			storeId: usersTable.storeId,
			name: usersTable.name,
			username: usersTable.username,
			role: usersTable.role,
			isActive: usersTable.isActive,
			createdAt: usersTable.createdAt,
			storeIsActive: storesTable.isActive
		})
		.from(sessionsTable)
		.innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
		.innerJoin(storesTable, eq(usersTable.storeId, storesTable.id))
		.where(eq(sessionsTable.id, sessionId))
		.limit(1);

	if (!row) return null;

	if (Date.now() >= row.expiresAt.getTime()) {
		await db.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
		return null;
	}

	if (!row.isActive || !row.storeIsActive) {
		return null;
	}

	return {
		id: row.id,
		storeId: row.storeId,
		name: row.name,
		username: row.username,
		role: row.role,
		isActive: row.isActive,
		createdAt: row.createdAt
	};
}

export async function invalidateSession(sessionId: string) {
	await db.delete(sessionsTable).where(eq(sessionsTable.id, sessionId));
}

export async function invalidateUserSessions(userId: string) {
	await db.delete(sessionsTable).where(eq(sessionsTable.userId, userId));
}

/** Housekeeping: drop expired sessions (call opportunistically on login). */
export async function purgeExpiredSessions() {
	await db.delete(sessionsTable).where(lt(sessionsTable.expiresAt, new Date()));
}

export async function verifyPassword(password: string, hash: string) {
	return bcrypt.compare(password, hash);
}

export async function hashPassword(password: string) {
	return bcrypt.hash(password, 10);
}
