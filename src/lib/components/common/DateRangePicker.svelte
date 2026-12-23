<script lang="ts">
	import { Calendar } from '@lucide/svelte';
	import { toLocalDateString } from '$lib/utils/formatters.js';

	interface DateRangePickerProps {
		from?: string;
		to?: string;
		onchange?: () => void;
		class?: string;
	}

	let {
		from = $bindable(''),
		to = $bindable(''),
		onchange,
		class: className = ''
	}: DateRangePickerProps = $props();

	function formatDate(d: Date): string {
		return toLocalDateString(d);
	}

	function setPreset(preset: 'today' | 'yesterday' | '7d' | '30d' | 'this_month') {
		const now = new Date();
		const todayStr = formatDate(now);

		if (preset === 'today') {
			from = todayStr;
			to = todayStr;
		} else if (preset === 'yesterday') {
			const y = new Date(now);
			y.setDate(y.getDate() - 1);
			const yStr = formatDate(y);
			from = yStr;
			to = yStr;
		} else if (preset === '7d') {
			const past = new Date(now);
			past.setDate(past.getDate() - 7);
			from = formatDate(past);
			to = todayStr;
		} else if (preset === '30d') {
			const past = new Date(now);
			past.setDate(past.getDate() - 30);
			from = formatDate(past);
			to = todayStr;
		} else if (preset === 'this_month') {
			const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
			from = formatDate(startOfMonth);
			to = todayStr;
		}

		onchange?.();
	}
</script>

<div class="flex flex-wrap items-center gap-2 {className}">
	<div
		class="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs shadow-xs"
	>
		<Calendar class="h-3.5 w-3.5 shrink-0 text-text-muted" />
		<span class="text-[11px] font-medium tracking-wider text-text-muted uppercase">From:</span>
		<input
			type="date"
			bind:value={from}
			{onchange}
			class="cursor-pointer bg-transparent text-xs text-text-primary outline-none"
		/>
		<span class="ml-1 text-[11px] font-medium tracking-wider text-text-muted uppercase">To:</span>
		<input
			type="date"
			bind:value={to}
			{onchange}
			class="cursor-pointer bg-transparent text-xs text-text-primary outline-none"
		/>
	</div>

	<div class="inline-flex rounded-lg border border-border bg-surface-secondary/70 p-0.5 text-xs">
		<button
			type="button"
			class="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
			onclick={() => setPreset('today')}
		>
			Today
		</button>
		<button
			type="button"
			class="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
			onclick={() => setPreset('7d')}
		>
			7D
		</button>
		<button
			type="button"
			class="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
			onclick={() => setPreset('30d')}
		>
			30D
		</button>
		<button
			type="button"
			class="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-text-muted transition-colors hover:bg-surface hover:text-text-primary"
			onclick={() => setPreset('this_month')}
		>
			Month
		</button>
	</div>
</div>
