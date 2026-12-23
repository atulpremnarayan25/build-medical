import { db } from '$lib/server/db/index.js';
import { usersTable } from '$lib/server/db/schema.js';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import { hashPassword, invalidateUserSessions } from '$lib/server/auth/index.js';
import { logAudit } from '$lib/server/audit.js';
import { eq, and } from 'drizzle-orm';
import type { RequestEvent } from './$types.js';

export async function GET({ locals, params }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		if (locals.user.role !== 'owner_admin') {
			return errorResponse('FORBIDDEN', 'Only owner_admin can view user details', 403);
		}

		const user = await db.query.usersTable.findFirst({
			where: and(eq(usersTable.id, params.id), eq(usersTable.storeId, locals.user.storeId)),
			columns: {
				id: true,
				storeId: true,
				name: true,
				username: true,
				role: true,
				isActive: true,
				createdAt: true
			}
		});

		if (!user) {
			return errorResponse('NOT_FOUND', 'User not found', 404);
		}

		return jsonResponse(user);
	} catch (err: any) {
		return errorResponse('INTERNAL_ERROR', err.message, 500);
	}
}

export async function PATCH({ locals, params, request }: RequestEvent) {
	try {
		if (!locals.user) {
			return errorResponse('UNAUTHORIZED', 'Unauthorized', 401);
		}

		if (locals.user.role !== 'owner_admin') {
			return errorResponse('FORBIDDEN', 'Only owner_admin can modify users', 403);
		}

		const target = await db.query.usersTable.findFirst({
			where: and(eq(usersTable.id, params.id), eq(usersTable.storeId, locals.user.storeId))
		});

		if (!target) {
			return errorResponse('NOT_FOUND', 'User not found', 404);
		}

		const body = await request.json();
		const updateData: Record<string, any> = {};

		if (typeof body.isActive === 'boolean') {
			// Prevent disabling the current admin if they are the one logged in
			if (target.id === locals.user.id && !body.isActive) {
				return errorResponse('INVALID_ACTION', 'Cannot deactivate your own account', 400);
			}
			updateData.isActive = body.isActive;
		}

		if (body.password && typeof body.password === 'string') {
			if (body.password.length < 8) {
				return errorResponse('VALIDATION_ERROR', 'Password must be at least 8 characters', 400);
			}
			updateData.passwordHash = await hashPassword(body.password);
		}

		if (body.name && typeof body.name === 'string') {
			updateData.name = body.name.trim();
		}

		const updated = await db.transaction(async (tx) => {
			if (body.role && (body.role === 'biller' || body.role === 'owner_admin')) {
				if (target.role === 'owner_admin' && body.role !== 'owner_admin') {
					const admins = await tx
						.select({ id: usersTable.id })
						.from(usersTable)
						.where(
							and(
								eq(usersTable.storeId, locals.user!.storeId),
								eq(usersTable.role, 'owner_admin'),
								eq(usersTable.isActive, true)
							)
						)
						.for('update');
					if (admins.length <= 1) {
						return { error: 'LAST_ADMIN' as const };
					}
				}
				updateData.role = body.role;
			}

			if (Object.keys(updateData).length === 0) {
				return { error: 'EMPTY' as const };
			}

			const [row] = await tx
				.update(usersTable)
				.set(updateData)
				.where(and(eq(usersTable.id, params.id), eq(usersTable.storeId, locals.user!.storeId)))
				.returning({
					id: usersTable.id,
					storeId: usersTable.storeId,
					name: usersTable.name,
					username: usersTable.username,
					role: usersTable.role,
					isActive: usersTable.isActive,
					createdAt: usersTable.createdAt
				});

			return { row };
		});

		if ('error' in updated) {
			if (updated.error === 'LAST_ADMIN') {
				return errorResponse(
					'INVALID_ACTION',
					'Cannot demote the last active owner_admin account for this store',
					400
				);
			}
			return errorResponse('BAD_REQUEST', 'No update fields provided', 400);
		}

		const updatedUser = updated.row;

		if (updateData.passwordHash || updateData.isActive === false) {
			await invalidateUserSessions(params.id);
		}

		await logAudit(db, {
			storeId: locals.user.storeId,
			entityType: 'user',
			entityId: params.id,
			action: 'update',
			performedBy: locals.user.id,
			beforeValue: { name: target.name, role: target.role, isActive: target.isActive },
			afterValue: {
				name: updatedUser.name,
				role: updatedUser.role,
				isActive: updatedUser.isActive,
				passwordReset: Boolean(updateData.passwordHash)
			}
		});

		return jsonResponse(updatedUser);
	} catch (err: any) {
		return errorResponse('BAD_REQUEST', err.message, 400);
	}
}
