import type { Handle } from '@sveltejs/kit';
import { validateSession } from '$lib/server/auth/index.js';

export const handle: Handle = async ({ event, resolve }) => {
	const sessionId = event.cookies.get('sessionId');

	if (sessionId) {
		const user = await validateSession(sessionId);
		if (user) {
			event.locals.user = {
				id: user.id,
				storeId: user.storeId,
				name: user.name,
				username: user.username,
				role: user.role,
				isActive: user.isActive,
				active: user.isActive
			};
		} else {
			event.cookies.delete('sessionId', { path: '/' });
		}
	}

	// Protected routes check
	const isUnprotected =
		event.url.pathname === '/' ||
		event.url.pathname === '/login' ||
		event.url.pathname === '/register' ||
		event.url.pathname === '/api/health' ||
		event.url.pathname.startsWith('/api/public') ||
		event.url.pathname.startsWith('/shop/') ||
		event.url.pathname.startsWith('/api/storefront/') ||
		event.url.pathname.startsWith('/_app/');
	if (!isUnprotected && !event.locals.user) {
		if (event.url.pathname.startsWith('/api/')) {
			return new Response(JSON.stringify({ error: 'Unauthorized' }), {
				status: 401,
				headers: { 'Content-Type': 'application/json' }
			});
		}
		const targetPath = `${event.url.pathname}${event.url.search}`;
		const loginLocation =
			event.url.pathname !== '/dashboard' &&
			targetPath.startsWith('/') &&
			!targetPath.startsWith('//')
				? `/login?redirectTo=${encodeURIComponent(targetPath)}`
				: '/login';
		return new Response(null, {
			status: 302,
			headers: {
				location: loginLocation
			}
		});
	}

	// Centralized RBAC: restrict administrative operations to owner_admin
	if (event.locals.user && event.locals.user.role !== 'owner_admin') {
		const pathname =
			event.url.pathname.length > 1 ? event.url.pathname.replace(/\/+$/, '') : event.url.pathname;
		const method = event.request.method;
		const isWrite = method === 'POST' || method === 'PATCH' || method === 'PUT';
		const isAdminOnly =
			pathname.startsWith('/api/users') ||
			pathname.startsWith('/api/sync') ||
			pathname.startsWith('/api/settings/backup') ||
			pathname.startsWith('/api/settings/network') ||
			(isWrite && pathname.startsWith('/api/settings')) ||
			pathname.startsWith('/api/reports') ||
			pathname.startsWith('/api/inventory/adjustments') ||
			pathname.endsWith('/cancel') ||
			pathname.endsWith('/adjust') ||
			(isWrite && pathname.startsWith('/api/purchases')) ||
			(isWrite && pathname.startsWith('/api/suppliers')) ||
			(isWrite && pathname.startsWith('/api/products')) ||
			(isWrite && pathname.startsWith('/api/batches')) ||
			method === 'DELETE';

		if (isAdminOnly) {
			return new Response(JSON.stringify({ error: 'Forbidden: Admin role required' }), {
				status: 403,
				headers: { 'Content-Type': 'application/json' }
			});
		}
	}

	// Authenticated pages must never be served from cache: after logout, a
	// cached copy (HTTP cache or back/forward cache) would show the app as
	// still logged in. Scope to document requests to keep API responses' own
	// caching semantics untouched.
	const response = await resolve(event);

	// Defensive HTTP security headers
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
	response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');
	if (process.env.NODE_ENV === 'production') {
		response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
	}

	// Static asset caching for fonts, icons, immutable chunks
	if (event.url.pathname.startsWith('/_app/immutable/')) {
		response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
	} else if (event.url.pathname.match(/\.(woff2?|ttf|otf|eot|webp|avif|png|jpg|jpeg|svg|ico)$/)) {
		response.headers.set('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
	}

	const acceptsHtml = event.request.headers.get('accept')?.includes('text/html') ?? false;
	if (event.locals.user && acceptsHtml) {
		response.headers.set('Cache-Control', 'no-store');
	}

	return response;
};
