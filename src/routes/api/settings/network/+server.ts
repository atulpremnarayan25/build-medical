import type { RequestHandler } from './$types.js';
import { jsonResponse, errorResponse } from '$lib/server/apiUtils.js';
import { getNetworkTopology } from '$lib/server/network/pairing.js';

export const GET: RequestHandler = async ({ url, locals }) => {
	try {
		if (!locals.user || locals.user.role !== 'owner_admin') {
			return errorResponse('FORBIDDEN', 'Administrative privilege required', 403);
		}

		const portParam = url.searchParams.get('port');
		const ipParam = url.searchParams.get('ip') || undefined;

		const rawPort = portParam
			? parseInt(portParam, 10)
			: url.port
				? parseInt(url.port, 10)
				: Number(process.env.PORT || 3000);
		const port =
			Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535
				? rawPort
				: Number(process.env.PORT || 3000);

		const topology = await getNetworkTopology(port, ipParam, locals.user.storeId);
		return jsonResponse(topology);
	} catch (err: any) {
		console.error('Failed to get network topology:', err);
		return errorResponse(
			'NETWORK_TOPOLOGY_ERROR',
			err.message || 'Failed to query network interfaces',
			500
		);
	}
};
