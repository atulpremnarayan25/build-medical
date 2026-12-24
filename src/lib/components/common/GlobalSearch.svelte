<script lang="ts">
	import {
		Search,
		X,
		Loader2,
		Package,
		Layers,
		Users,
		Truck,
		FileText,
		Receipt,
		Warehouse,
		ShieldAlert,
		CornerDownLeft,
		AlertCircle,
		LogIn,
		RefreshCw
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, tick, type Component } from 'svelte';

	type ResultCategory = 'Product' | 'Batch' | 'Customer' | 'Supplier' | 'Sale' | 'Purchase';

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
		badgeClass: string;
		adminOnly?: boolean;
	}

	let open = $state(false);
	let query = $state('');
	let loading = $state(false);
	let debouncing = $state(false);
	let searchError = $state<'unauthorized' | 'failed' | null>(null);
	let activeIndex = $state(0);
	let activeCategory = $state<'All' | ResultCategory>('All');
	let results = $state<SearchResult[]>([]);

	let dialogEl = $state<HTMLDivElement | null>(null);
	let resultsContainerRef = $state<HTMLDivElement | null>(null);
	let previouslyFocused: HTMLElement | null = null;

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	let activeAbort: AbortController | undefined;

	let isOwnerAdmin = $derived(page.data?.user?.role === 'owner_admin');

	const categories: Array<{ id: 'All' | ResultCategory; label: string }> = [
		{ id: 'All', label: 'All' },
		{ id: 'Product', label: 'Products' },
		{ id: 'Batch', label: 'Batches' },
		{ id: 'Customer', label: 'Customers' },
		{ id: 'Supplier', label: 'Suppliers' },
		{ id: 'Sale', label: 'Sales' },
		{ id: 'Purchase', label: 'Purchases' }
	];

	const allQuickLinks: QuickLink[] = [
		{
			title: 'New Sale Invoice',
			subtitle: 'Open keyboard-first counter POS billing terminal',
			href: '/sales/new',
			icon: Receipt,
			badge: 'POS Counter',
			badgeClass: 'bg-accent-light text-accent border-accent/25'
		},
		{
			title: 'FEFO Batch & Expiry Monitor',
			subtitle: 'Inspect stock lots, near-expiry (<90d) alerts, and shelf quantities',
			href: '/inventory/batches',
			icon: Warehouse,
			badge: 'Inventory',
			badgeClass: 'bg-warning-light text-warning border-warning/25'
		},
		{
			title: 'Customer Khata & Receivables',
			subtitle: 'Manage wholesale chemists, credit limits, and outstanding dues',
			href: '/customers',
			icon: Users,
			badge: 'Receivables',
			badgeClass: 'bg-info-light text-info border-info/25'
		},
		{
			title: 'New Inward Purchase (GRN)',
			subtitle: 'Record supplier bill, batch numbers, MRP, and expiry dates',
			href: '/purchases/new',
			icon: Package,
			badge: 'Inward GRN',
			badgeClass: 'bg-success-light text-success border-success/25',
			adminOnly: true
		},
		{
			title: 'Schedule H1 & Form 35 Register',
			subtitle: 'Statutory prescription compliance log for regulated drugs',
			href: '/reports/schedule-h1',
			icon: ShieldAlert,
			badge: 'Statutory H1',
			badgeClass: 'bg-schedule-h1-light text-schedule-h1 border-schedule-h1/30',
			adminOnly: true
		},
		{
			title: 'GSTR-1 Tax Filing Statement',
			subtitle: 'Table 4 B2B, Table 7 B2C, and Table 12 HSN tax summary',
			href: '/reports/gst',
			icon: FileText,
			badge: 'GST Filing',
			badgeClass: 'bg-surface-secondary text-text-secondary border-border',
			adminOnly: true
		}
	];

	let quickLinks = $derived(allQuickLinks.filter((link) => !link.adminOnly || isOwnerAdmin));

	const typeIconMap: Record<ResultCategory, Component> = {
		Product: Package,
		Batch: Layers,
		Customer: Users,
		Supplier: Truck,
		Sale: Receipt,
		Purchase: FileText
	};

	const typeBadgeMap: Record<ResultCategory, { label: string; className: string }> = {
		Product: {
			label: 'Product',
			className: 'bg-accent-light text-accent border-accent/25'
		},
		Batch: {
			label: 'Batch Lot',
			className: 'bg-warning-light text-warning border-warning/25'
		},
		Customer: {
			label: 'Customer',
			className: 'bg-success-light text-success border-success/25'
		},
		Supplier: {
			label: 'Supplier',
			className: 'bg-warning-light text-warning border-warning/25'
		},
		Sale: {
			label: 'Sale Invoice',
			className: 'bg-info-light text-info border-info/25'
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
		loading || debouncing || searchError
			? []
			: trimmedQuery.length >= 2
				? filteredResults.map((r) => r.href)
				: trimmedQuery.length === 0
					? quickLinks.map((q) => q.href)
					: []
	);

	let activeOptionId = $derived(
		open && navigableHrefs.length > 0 && activeIndex >= 0 && activeIndex < navigableHrefs.length
			? `global-search-opt-${activeIndex}`
			: undefined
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

	function closeSearch(restoreFocus = true) {
		if (!open) return;
		open = false;
		debouncing = false;
		searchError = null;
		clearTimeout(debounceTimer);
		activeAbort?.abort();
		document.body.style.overflow = '';
		if (restoreFocus && previouslyFocused && typeof previouslyFocused.focus === 'function') {
			const target = previouslyFocused;
			previouslyFocused = null;
			tick().then(() => target.focus());
		} else {
			previouslyFocused = null;
		}
	}

	function openSearch() {
		previouslyFocused = document.activeElement as HTMLElement | null;
		open = true;
		query = '';
		results = [];
		loading = false;
		debouncing = false;
		searchError = null;
		activeIndex = 0;
		activeCategory = 'All';
		document.body.style.overflow = 'hidden';
		tick().then(() => {
			document.getElementById('global-search-input')?.focus();
		});
	}

	function toggleSearch() {
		if (open) {
			closeSearch(true);
		} else {
			openSearch();
		}
	}

	function setCategory(cat: 'All' | ResultCategory) {
		if (activeCategory === cat) return;
		activeCategory = cat;
		activeIndex = 0;
		if (trimmedQuery.length >= 2) {
			void performSearch();
		} else {
			scrollToSelected();
		}
	}

	function trapFocusInDialog(e: KeyboardEvent) {
		if (!dialogEl) return;
		const focusables = Array.from(
			dialogEl.querySelectorAll<HTMLElement>(
				'input:not([disabled]), button:not([disabled]):not([tabindex="-1"]), [href], [tabindex]:not([tabindex="-1"])'
			)
		);
		if (focusables.length === 0) return;
		const first = focusables[0];
		const last = focusables[focusables.length - 1];
		const active = document.activeElement as HTMLElement | null;

		if (e.shiftKey) {
			if (!active || active === first || !dialogEl.contains(active)) {
				e.preventDefault();
				last.focus();
			}
		} else if (!active || active === last || !dialogEl.contains(active)) {
			e.preventDefault();
			first.focus();
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			e.stopPropagation();
			toggleSearch();
			return;
		}
		if (!open) return;

		if (e.key === 'Escape') {
			// Stop immediate propagation in capture phase so underlying z-50 Modal dialogs
			// do not simultaneously close when dismissing the command palette.
			e.preventDefault();
			e.stopImmediatePropagation();
			closeSearch(true);
			return;
		}

		if (e.key === 'Tab') {
			trapFocusInDialog(e);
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
		// Capture phase guarantees GlobalSearch intercepts Escape before lower-z modals
		window.addEventListener('keydown', handleKeydown, true);
		return () => {
			window.removeEventListener('keydown', handleKeydown, true);
			clearTimeout(debounceTimer);
			activeAbort?.abort();
			if (open) {
				document.body.style.overflow = '';
			}
		};
	});

	async function performSearch() {
		const trimmed = query.trim();
		debouncing = false;
		if (trimmed.length < 2) {
			results = [];
			searchError = null;
			activeIndex = 0;
			return;
		}

		activeAbort?.abort();
		const controller = new AbortController();
		activeAbort = controller;
		loading = true;
		searchError = null;

		try {
			const params = new URLSearchParams({ q: trimmed });
			if (activeCategory !== 'All') {
				params.set('type', activeCategory);
				params.set('limit', '15');
			}
			const res = await fetch(`/api/search?${params.toString()}`, {
				signal: controller.signal
			});

			if (res.status === 401) {
				results = [];
				activeIndex = 0;
				searchError = 'unauthorized';
				return;
			}

			if (!res.ok) {
				results = [];
				activeIndex = 0;
				searchError = 'failed';
				return;
			}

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
		} catch (e: unknown) {
			if (!(e instanceof DOMException && e.name === 'AbortError')) {
				console.error('Global search error:', e);
				results = [];
				activeIndex = 0;
				searchError = 'failed';
			}
		} finally {
			if (activeAbort === controller) {
				loading = false;
			}
		}
	}

	function onInput() {
		clearTimeout(debounceTimer);
		activeIndex = 0;
		searchError = null;

		if (query.trim().length < 2) {
			activeAbort?.abort();
			loading = false;
			debouncing = false;
			results = [];
			return;
		}

		debouncing = true;
		debounceTimer = setTimeout(() => {
			void performSearch();
		}, 200);
	}

	function clearQuery() {
		clearTimeout(debounceTimer);
		activeAbort?.abort();
		query = '';
		results = [];
		loading = false;
		debouncing = false;
		searchError = null;
		activeIndex = 0;
		activeCategory = 'All';
		document.getElementById('global-search-input')?.focus();
	}

	function selectResult(href: string) {
		closeSearch(false);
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
		<span class="hidden sm:inline lg:hidden">Search products, batches, bills...</span>
		<span class="sm:hidden">Search...</span>
	</span>
	<kbd
		class="ml-auto hidden rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-muted sm:inline"
	>
		Ctrl+K
	</kbd>
</button>

<!-- Command Palette Modal (z-[70] stacks cleanly above z-50 form/confirmation modals) -->
{#if open}
	<div
		class="fixed inset-0 z-[70] flex items-start justify-center pt-14 sm:pt-20"
		role="dialog"
		aria-modal="true"
		aria-label="Global search command palette"
	>
		<!-- Backdrop (removed from Tab sequence) -->
		<button
			type="button"
			tabindex="-1"
			class="fixed inset-0 cursor-default appearance-none bg-black/55 backdrop-blur-[1px] transition-opacity outline-none"
			onclick={() => closeSearch(true)}
			aria-label="Close search"
		></button>

		<!-- Dialog Container -->
		<div
			bind:this={dialogEl}
			class="relative mx-4 w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
		>
			<!-- Search Input Bar (WAI-ARIA 1.2 Combobox) -->
			<div class="flex items-center gap-3 border-b border-border px-4 py-3">
				<Search size={18} class="shrink-0 text-accent" />
				<input
					id="global-search-input"
					type="text"
					role="combobox"
					aria-expanded={navigableHrefs.length > 0}
					aria-controls="global-search-listbox"
					aria-activedescendant={activeOptionId}
					aria-autocomplete="list"
					aria-label="Search products, batches, customers, suppliers, and invoices"
					bind:value={query}
					oninput={onInput}
					class="flex-1 bg-transparent text-sm font-medium text-text-primary placeholder:text-text-muted focus:outline-none"
					placeholder="Search products, batch numbers, GSTIN, customers, invoices..."
					autocomplete="off"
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
					onclick={() => closeSearch(true)}
					aria-label="Close search"
					class="rounded border border-border bg-surface-secondary px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
				>
					ESC
				</button>
			</div>

			<!-- Category Filter Pills (shown when query >= 2 chars) -->
			{#if trimmedQuery.length >= 2}
				<div
					class="flex items-center gap-1.5 overflow-x-auto border-b border-border bg-surface-secondary px-4 py-2"
					role="group"
					aria-label="Filter search results by record type"
				>
					{#each categories as cat (cat.id)}
						{@const count =
							activeCategory === 'All'
								? cat.id === 'All'
									? results.length
									: results.filter((r) => r.type === cat.id).length
								: activeCategory === cat.id
									? filteredResults.length
									: 0}
						<button
							type="button"
							aria-pressed={activeCategory === cat.id}
							onclick={() => setCategory(cat.id)}
							class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors {activeCategory ===
							cat.id
								? 'border-accent-solid bg-accent-solid text-white'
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
			<div bind:this={resultsContainerRef} class="max-h-96 overflow-y-auto p-2">
				{#if loading || debouncing}
					<div
						class="flex items-center justify-center gap-2 p-8 text-xs text-text-muted"
						role="status"
						aria-live="polite"
					>
						<Loader2 class="h-4 w-4 animate-spin text-accent" />
						<span>Searching store records...</span>
					</div>
				{:else if searchError === 'unauthorized'}
					<div
						class="flex flex-col items-center justify-center gap-2.5 p-8 text-center"
						role="alert"
					>
						<AlertCircle class="h-6 w-6 text-warning" />
						<div>
							<p class="text-xs font-semibold text-text-primary">Your session has expired</p>
							<p class="mt-0.5 text-[11px] text-text-muted">
								Sign in again to search store inventory, parties, and invoices.
							</p>
						</div>
						<button
							type="button"
							onclick={() =>
								selectResult(`/login?redirectTo=${encodeURIComponent(page.url.pathname)}`)}
							class="mt-1 inline-flex items-center gap-1.5 rounded-md bg-accent-solid px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-solid-hover"
						>
							<LogIn size={14} />
							<span>Sign In</span>
						</button>
					</div>
				{:else if searchError === 'failed'}
					<div
						class="flex flex-col items-center justify-center gap-2.5 p-8 text-center"
						role="alert"
					>
						<AlertCircle class="h-6 w-6 text-danger" />
						<div>
							<p class="text-xs font-semibold text-text-primary">Unable to complete search</p>
							<p class="mt-0.5 text-[11px] text-text-muted">
								Check your local LAN server connection and retry.
							</p>
						</div>
						<button
							type="button"
							onclick={() => void performSearch()}
							class="mt-1 inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-secondary px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-surface-hover"
						>
							<RefreshCw size={13} />
							<span>Retry Search</span>
						</button>
					</div>
				{:else if trimmedQuery.length === 1}
					<div class="p-8 text-center text-xs text-text-muted" role="status">
						Type at least 2 characters to search products, batch numbers, parties, and invoices...
					</div>
				{:else if trimmedQuery.length >= 2 && filteredResults.length === 0}
					<div class="p-8 text-center text-xs text-text-muted" role="status">
						No matching {activeCategory === 'All' ? 'records' : activeCategory.toLowerCase() + 's'} found
						for "<span class="font-semibold text-text-primary">{trimmedQuery}</span>"
					</div>
				{:else if trimmedQuery.length >= 2}
					<div
						id="global-search-listbox"
						role="listbox"
						aria-label="Matching store records"
						class="space-y-1"
					>
						{#each filteredResults as result, idx (result.id)}
							{@const selected = idx === activeIndex}
							{@const badge = typeBadgeMap[result.type]}
							<button
								id="global-search-opt-{idx}"
								type="button"
								role="option"
								aria-selected={selected}
								data-selected={selected}
								class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors {selected
									? 'bg-accent-light text-text-primary'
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
					<div id="global-search-quick-heading" class="px-2.5 pt-1.5 pb-1">
						<span
							class="font-mono text-[10px] font-semibold tracking-wider text-text-muted uppercase"
						>
							Quick Counter Navigation
						</span>
					</div>
					<div
						id="global-search-listbox"
						role="listbox"
						aria-labelledby="global-search-quick-heading"
						class="space-y-1"
					>
						{#each quickLinks as item, idx (item.href)}
							{@const selected = idx === activeIndex}
							<button
								id="global-search-opt-{idx}"
								type="button"
								role="option"
								aria-selected={selected}
								data-selected={selected}
								class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors {selected
									? 'bg-accent-light text-text-primary'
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
								<CornerDownLeft
									size={14}
									class="shrink-0 {selected ? 'text-accent opacity-100' : 'opacity-0'}"
								/>
							</button>
						{/each}
					</div>
				{/if}
			</div>

			<!-- Keyboard Hints Footer -->
			<div
				class="flex items-center justify-between border-t border-border bg-surface-secondary px-4 py-2 text-[11px] text-text-muted"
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
