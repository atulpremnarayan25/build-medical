<script lang="ts">
	import {
		Search,
		X,
		Loader2,
		Package,
		Users,
		Truck,
		FileText,
		Receipt,
		Warehouse,
		ShieldAlert,
		CornerDownLeft
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { onMount, tick, type Component } from 'svelte';

	type ResultCategory = 'Product' | 'Customer' | 'Supplier' | 'Sale' | 'Purchase';

	interface SearchResult {
		id: string;
		type: ResultCategory;
		title: string;
		subtitle: string;
		href: string;
		icon: Component;
	}

	interface QuickLink {
		title: string;
		subtitle: string;
		href: string;
		icon: Component;
		badge: string;
		shortcut?: string;
		badgeClass: string;
	}

	let open = $state(false);
	let query = $state('');
	let loading = $state(false);
	let activeIndex = $state(0);
	let activeCategory = $state<'All' | ResultCategory>('All');
	let results = $state<SearchResult[]>([]);
	let resultsContainerRef = $state<HTMLDivElement | null>(null);

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	let activeAbort: AbortController | undefined;

	const categories: Array<{ id: 'All' | ResultCategory; label: string }> = [
		{ id: 'All', label: 'All' },
		{ id: 'Product', label: 'Products' },
		{ id: 'Customer', label: 'Customers' },
		{ id: 'Supplier', label: 'Suppliers' },
		{ id: 'Sale', label: 'Sales' },
		{ id: 'Purchase', label: 'Purchases' }
	];

	const quickLinks: QuickLink[] = [
		{
			title: 'New Sale Invoice',
			subtitle: 'Open keyboard-first counter POS billing terminal',
			href: '/sales/new',
			icon: Receipt,
			badge: 'POS Billing',
			shortcut: 'Ctrl+N',
			badgeClass: 'bg-accent-light text-accent border-accent/20'
		},
		{
			title: 'New Inward Purchase (GRN)',
			subtitle: 'Record supplier bill, batch numbers, MRP, and expiry dates',
			href: '/purchases/new',
			icon: Package,
			badge: 'Inward GRN',
			badgeClass: 'bg-success-light text-success border-success/20'
		},
		{
			title: 'FEFO Batch & Expiry Monitor',
			subtitle: 'Inspect stock lots, near-expiry (<90d) alerts, and adjustments',
			href: '/inventory/batches',
			icon: Warehouse,
			badge: 'Inventory',
			badgeClass: 'bg-warning-light text-warning border-warning/20'
		},
		{
			title: 'Customer Khata & Receivables',
			subtitle: 'Manage wholesale chemists, credit limits, and outstanding dues',
			href: '/customers',
			icon: Users,
			badge: 'Receivables',
			badgeClass: 'bg-info-light text-info border-info/20'
		},
		{
			title: 'Schedule H1 & Form 35 Register',
			subtitle: 'Statutory prescription compliance log for regulated drugs',
			href: '/reports/schedule-h1',
			icon: ShieldAlert,
			badge: 'Statutory',
			badgeClass: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/25'
		},
		{
			title: 'GSTR-1 Tax Filing Statement',
			subtitle: 'Table 4 B2B, Table 7 B2C, and Table 12 HSN tax summary',
			href: '/reports/gst',
			icon: FileText,
			badge: 'GST Filing',
			badgeClass: 'bg-surface-secondary text-text-secondary border-border'
		}
	];

	const typeIconMap: Record<ResultCategory, Component> = {
		Product: Package,
		Customer: Users,
		Supplier: Truck,
		Sale: Receipt,
		Purchase: FileText
	};

	const typeBadgeMap: Record<ResultCategory, { label: string; className: string }> = {
		Product: {
			label: 'Product',
			className: 'bg-accent-light text-accent border-accent/20'
		},
		Customer: {
			label: 'Customer',
			className: 'bg-success-light text-success border-success/20'
		},
		Supplier: {
			label: 'Supplier',
			className: 'bg-warning-light text-warning border-warning/20'
		},
		Sale: {
			label: 'Sale Invoice',
			className: 'bg-info-light text-info border-info/20'
		},
		Purchase: {
			label: 'Purchase GRN',
			className: 'bg-surface-secondary text-text-secondary border-border'
		}
	};

	let trimmedQuery = $derived(query.trim());

	let filteredResults = $derived(
		activeCategory === 'All' ? results : results.filter((r) => r.type === activeCategory)
	);

	let navigableHrefs = $derived(
		trimmedQuery.length >= 2
			? filteredResults.map((r) => r.href)
			: trimmedQuery.length === 0
				? quickLinks.map((q) => q.href)
				: []
	);

	function scrollToSelected() {
		tick().then(() => {
			if (!resultsContainerRef) return;
			const selectedEl = resultsContainerRef.querySelector(
				'[data-selected="true"]'
			) as HTMLElement | null;
			selectedEl?.scrollIntoView({ block: 'nearest' });
		});
	}

	function closeSearch() {
		open = false;
		clearTimeout(debounceTimer);
		activeAbort?.abort();
	}

	function toggleSearch() {
		if (open) {
			closeSearch();
		} else {
			open = true;
			query = '';
			results = [];
			activeIndex = 0;
			activeCategory = 'All';
			tick().then(() => {
				document.getElementById('global-search-input')?.focus();
			});
		}
	}

	function setCategory(cat: 'All' | ResultCategory) {
		activeCategory = cat;
		activeIndex = 0;
		scrollToSelected();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			toggleSearch();
			return;
		}
		if (!open) return;

		if (e.key === 'Escape') {
			e.preventDefault();
			closeSearch();
			return;
		}

		if (navigableHrefs.length === 0) return;

		if (e.key === 'ArrowDown') {
			e.preventDefault();
			activeIndex = (activeIndex + 1) % navigableHrefs.length;
			scrollToSelected();
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			activeIndex = (activeIndex - 1 + navigableHrefs.length) % navigableHrefs.length;
			scrollToSelected();
		} else if (e.key === 'Enter' && navigableHrefs[activeIndex]) {
			e.preventDefault();
			selectResult(navigableHrefs[activeIndex]);
		}
	}

	onMount(() => {
		window.addEventListener('keydown', handleKeydown);
		return () => {
			window.removeEventListener('keydown', handleKeydown);
			clearTimeout(debounceTimer);
			activeAbort?.abort();
		};
	});

	async function performSearch() {
		const trimmed = query.trim();
		if (trimmed.length < 2) {
			results = [];
			activeIndex = 0;
			return;
		}

		activeAbort?.abort();
		const controller = new AbortController();
		activeAbort = controller;
		loading = true;
		try {
			const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
				signal: controller.signal
			});
			if (res.ok) {
				const json = await res.json();
				const items: Array<{
					id?: string;
					type: ResultCategory;
					title: string;
					subtitle: string;
					href: string;
				}> = json?.data?.items || json?.items || [];
				results = items.map((item, index) => ({
					id: item.id ?? `${item.type}-${index}-${item.href}`,
					type: item.type,
					title: item.title,
					subtitle: item.subtitle,
					href: item.href,
					icon: typeIconMap[item.type] || FileText
				}));
				activeIndex = 0;
			} else {
				results = [];
			}
		} catch (e: unknown) {
			if (!(e instanceof DOMException && e.name === 'AbortError')) {
				console.error('Global search error:', e);
				results = [];
			}
		} finally {
			if (activeAbort === controller) {
				loading = false;
			}
		}
	}

	function onInput() {
		clearTimeout(debounceTimer);
		if (query.trim().length < 2) {
			activeAbort?.abort();
			loading = false;
			results = [];
			activeIndex = 0;
			return;
		}
		debounceTimer = setTimeout(performSearch, 200);
	}

	function clearQuery() {
		query = '';
		results = [];
		activeIndex = 0;
		activeCategory = 'All';
		document.getElementById('global-search-input')?.focus();
	}

	function selectResult(href: string) {
		closeSearch();
		goto(href);
	}
</script>

<!-- Topbar Global Search Trigger -->
<button
	type="button"
	class="group flex flex-1 items-center gap-2 rounded-md border border-border bg-surface-secondary px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-border-strong hover:text-text-secondary sm:max-w-sm"
	onclick={toggleSearch}
	aria-label="Global search (Ctrl+K)"
>
	<Search size={15} class="shrink-0 text-text-muted transition-colors group-hover:text-accent" />
	<span class="truncate text-left">
		<span class="hidden lg:inline">Search products, batches, parties, bills...</span>
		<span class="hidden sm:inline lg:hidden">Search products, bills...</span>
		<span class="sm:hidden">Search...</span>
	</span>
	<kbd
		class="ml-auto hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-muted sm:inline"
	>
		Ctrl+K
	</kbd>
</button>

<!-- Command Palette Modal -->
{#if open}
	<div
		class="fixed inset-0 z-50 flex items-start justify-center pt-14 sm:pt-20"
		role="dialog"
		aria-modal="true"
		aria-label="Global search command palette"
	>
		<!-- Backdrop -->
		<button
			type="button"
			class="fixed inset-0 cursor-default appearance-none bg-black/50 backdrop-blur-[1px] transition-opacity outline-none"
			onclick={closeSearch}
			aria-label="Close search"
		></button>

		<!-- Dialog Container -->
		<div
			class="relative mx-4 w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
		>
			<!-- Search Input Bar -->
			<div class="flex items-center gap-3 border-b border-border px-4 py-3">
				<Search size={18} class="shrink-0 text-accent" />
				<input
					id="global-search-input"
					type="text"
					bind:value={query}
					oninput={onInput}
					class="flex-1 bg-transparent text-sm font-medium text-text-primary placeholder:text-text-muted focus:outline-none"
					placeholder="Search products, generic compositions, GSTIN, customers, invoices..."
					autocomplete="off"
					aria-autocomplete="list"
				/>
				{#if query.length > 0}
					<button
						type="button"
						onclick={clearQuery}
						aria-label="Clear search query"
						class="rounded p-1 text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
					>
						<X size={15} />
					</button>
				{/if}
				<button
					type="button"
					onclick={closeSearch}
					aria-label="Close search"
					class="rounded border border-border bg-surface-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
				>
					ESC
				</button>
			</div>

			<!-- Category Filter Pills (shown when query >= 2 chars) -->
			{#if trimmedQuery.length >= 2}
				<div
					class="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-surface-secondary/60 px-4 py-2"
				>
					{#each categories as cat (cat.id)}
						{@const count =
							cat.id === 'All' ? results.length : results.filter((r) => r.type === cat.id).length}
						<button
							type="button"
							onclick={() => setCategory(cat.id)}
							class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors {activeCategory ===
							cat.id
								? 'border-accent bg-accent text-white'
								: 'border-border bg-surface text-text-secondary hover:bg-surface-hover'}"
						>
							<span>{cat.label}</span>
							{#if count > 0}
								<span
									class="rounded-full px-1 font-mono text-[10px] {activeCategory === cat.id
										? 'bg-white/20 text-white'
										: 'bg-surface-secondary text-text-muted'}"
								>
									{count}
								</span>
							{/if}
						</button>
					{/each}
				</div>
			{/if}

			<!-- Results / Quick Links Body -->
			<div bind:this={resultsContainerRef} class="max-h-96 overflow-y-auto p-2" role="listbox">
				{#if loading}
					<div class="flex items-center justify-center gap-2 p-8 text-xs text-text-muted">
						<Loader2 class="h-4 w-4 animate-spin text-accent" />
						<span>Searching store records...</span>
					</div>
				{:else if trimmedQuery.length === 1}
					<div class="p-8 text-center text-xs text-text-muted">
						Type at least 2 characters to search products, parties, and invoices...
					</div>
				{:else if trimmedQuery.length >= 2 && filteredResults.length === 0}
					<div class="p-8 text-center text-xs text-text-muted">
						No matching {activeCategory === 'All' ? 'records' : activeCategory.toLowerCase() + 's'} found
						for "<span class="font-semibold text-text-primary">{trimmedQuery}</span>"
					</div>
				{:else if trimmedQuery.length >= 2}
					<div class="space-y-1">
						{#each filteredResults as result, idx (result.id)}
							{@const selected = idx === activeIndex}
							{@const badge = typeBadgeMap[result.type]}
							<button
								type="button"
								role="option"
								aria-selected={selected}
								data-selected={selected}
								class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors {selected
									? 'bg-accent-light/70 text-text-primary'
									: 'hover:bg-surface-hover'}"
								onmouseenter={() => (activeIndex = idx)}
								onclick={() => selectResult(result.href)}
							>
								<div
									class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-secondary text-text-secondary"
								>
									<result.icon size={17} />
								</div>
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-2">
										<span class="truncate text-xs font-semibold text-text-primary">
											{result.title}
										</span>
										{#if badge}
											<span
												class="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold {badge.className}"
											>
												{badge.label}
											</span>
										{/if}
									</div>
									<p class="mt-0.5 truncate text-[11px] text-text-muted">
										{result.subtitle}
									</p>
								</div>
								<CornerDownLeft
									size={14}
									class="shrink-0 {selected ? 'text-accent opacity-100' : 'opacity-0'}"
								/>
							</button>
						{/each}
					</div>
				{:else}
					<!-- Quick Actions when query is empty -->
					<div class="px-2.5 pt-1.5 pb-1">
						<span
							class="font-mono text-[10px] font-semibold tracking-wider text-text-muted uppercase"
						>
							Quick Counter Navigation
						</span>
					</div>
					<div class="space-y-1">
						{#each quickLinks as item, idx (item.href)}
							{@const selected = idx === activeIndex}
							<button
								type="button"
								role="option"
								aria-selected={selected}
								data-selected={selected}
								class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors {selected
									? 'bg-accent-light/70 text-text-primary'
									: 'hover:bg-surface-hover'}"
								onmouseenter={() => (activeIndex = idx)}
								onclick={() => selectResult(item.href)}
							>
								<div
									class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-secondary text-accent"
								>
									<item.icon size={16} />
								</div>
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-2">
										<span class="truncate text-xs font-semibold text-text-primary">
											{item.title}
										</span>
										<span
											class="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold {item.badgeClass}"
										>
											{item.badge}
										</span>
									</div>
									<p class="mt-0.5 truncate text-[11px] text-text-muted">{item.subtitle}</p>
								</div>
								{#if item.shortcut}
									<kbd
										class="hidden shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-muted sm:inline"
									>
										{item.shortcut}
									</kbd>
								{:else}
									<CornerDownLeft
										size={14}
										class="shrink-0 {selected ? 'text-accent opacity-100' : 'opacity-0'}"
									/>
								{/if}
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Keyboard Hints Footer -->
			<div
				class="flex items-center justify-between border-t border-border bg-surface-secondary/70 px-4 py-2 text-[11px] text-text-muted"
			>
				<div class="flex items-center gap-3">
					<span class="inline-flex items-center gap-1">
						<kbd class="rounded border border-border bg-surface px-1 font-mono text-[10px]">↑↓</kbd>
						<span>Navigate</span>
					</span>
					<span class="inline-flex items-center gap-1">
						<kbd class="rounded border border-border bg-surface px-1 font-mono text-[10px]">↵</kbd>
						<span>Open</span>
					</span>
					<span class="inline-flex items-center gap-1">
						<kbd class="rounded border border-border bg-surface px-1 font-mono text-[10px]">Esc</kbd
						>
						<span>Close</span>
					</span>
				</div>
				<span class="hidden font-mono text-[10px] sm:inline">MedStock ERP Command Palette</span>
			</div>
		</div>
	</div>
{/if}
