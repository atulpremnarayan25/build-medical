<script lang="ts">
	import { Badge } from '$lib/components/common';
	import { parsePharmaExpiryEndOfMonth } from '$lib/utils/formatters.js';

	type Props = {
		date: string; // YYYY-MM or YYYY-MM-DD
		status?: 'healthy' | 'expiring-soon' | 'expired'; // If backend provides status, use it
	};

	let { date, status }: Props = $props();

	let parsedDate = $derived(parsePharmaExpiryEndOfMonth(date));

	let derivedStatus = $derived.by(() => {
		if (status) return status;
		if (!parsedDate) return 'healthy';

		const now = new Date();
		const diffTime = parsedDate.getTime() - now.getTime();
		const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

		if (diffDays < 0) return 'expired';
		if (diffDays <= 90) return 'expiring-soon';
		return 'healthy';
	});

	let variant: 'success' | 'warning' | 'danger' = $derived(
		derivedStatus === 'healthy'
			? 'success'
			: derivedStatus === 'expiring-soon'
				? 'warning'
				: 'danger'
	);

	let formattedDate = $derived.by(() => {
		if (!parsedDate) return date;
		return parsedDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
	});

	let statusSuffix = $derived(
		derivedStatus === 'expired' ? ' · Exp' : derivedStatus === 'expiring-soon' ? ' · Soon' : ''
	);
</script>

<Badge {variant} size="sm" dot={true}>
	{formattedDate}{statusSuffix}
</Badge>
