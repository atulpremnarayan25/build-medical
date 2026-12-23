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
		CornerDownLeft,
		SlidersHorizontal
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';

	let open = $state(false);
	let query = $state('');
	let loading = $state(false);
	let activeIndex = $state(0);
	let results = $state<
		Array<{ type: string; title: string; subtitle: string; href: string; icon: any }>
	>([]);

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	let activeAbort: AbortController | undefined;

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
			setTimeout(() => {
				document.getElementById('global-search-input')?.focus();
			}, 30);
		}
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
		} else if (e.key === 'ArrowDown' && results.length > 0) {
			e.preventDefault();
			activeIndex = (activeIndex + 1) % results.length;
		} else if (e.key === 'ArrowUp' && results.length > 0) {
			e.preventDefault();
			activeIndex = (activeIndex - 1 + results.length) % results.length;
		} else if (e.key === 'Enter' && results.length > 0 && results[activeIndex]) {
			e.preventDefault();
			selectResult(results[activeIndex].href);
		}

		const list = query.length >= 2 ? filteredResults : quickLinks;
		if (list.length === 0) return;

		if (e.key === 'ArrowDown') {
			e.preventDefault();
			selectedIndex = (selectedIndex + 1) % list.length;
			scrollToSelected();
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			selectedIndex = (selectedIndex - 1 + list.length) % list.length;
			scrollToSelected();
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (list[selectedIndex]) {
				selectResult(list[selectedIndex].href);
			}
		}
	}

	function scrollToSelected() {
		tick().then(() => {
			if (!resultsContainerRef) return;
			const selectedEl = resultsContainerRef.querySelector('[data-selected="true"]') as HTMLElement;
			if (selectedEl) {
				selectedEl.scrollIntoView({ block: 'nearest' });
			}
		});
	}

	onMount(() => {
		window.addEventListener('keydown', handleKeydown);
		return () => {
			window.removeEventListener('keydown', handleKeydown);
			clearTimeout(debounceTimer);
			activeAbort?.abort();
		};
	});

	const typeIconMap: Record<string, any> = {
		Product: Package,
		Customer: Users,
		Supplier: Truck,
		Sale: FileText,
		Purchase: FileText
	};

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
				const items: any[] = json?.data?.items || json?.items || [];
				results = items.map((item) => ({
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
		} catch (e: any) {
			if (e?.name !== 'AbortError') {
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
		debounceTimer = setTimeout(performSearch, 250);
	}

	function selectResult(href: string) {
		closeSearch();
		goto(href);
	}

	const typeBadgeStyles: Record<SearchResult['type'], { color: string; label: string }> = {
		Product: { color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20', label: 'Medicine' },
		Customer: { color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20', label: 'Customer' },
		Supplier: { color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20', label: 'Supplier' },
		Sale: { color: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20', label: 'Sale Bill' },
		Purchase: { color: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20', label: 'Inward GRN' }
	};
</script>

<!-- Sleek Navbar Search Trigger -->
<button
	type="button"
	class="flex flex-1 items-center gap-2 rounded-md border border-border bg-surface-secondary px-3 py-1.5 text-sm text-text-muted transition-colors hover:border-border-strong hover:text-text-secondary sm:max-w-xs"
	onclick={toggleSearch}
	aria-label="Global search"
>
	<Search size={15} class="shrink-0 text-text-muted transition-colors group-hover:text-accent" />
	
	<span class="truncate text-left text-text-muted group-hover:text-text-secondary">
		<span class="hidden xl:inline">Search medicines, batches, customers, invoices...</span>
		<span class="hidden sm:inline xl:hidden">Search medicines, bills...</span>
		<span class="sm:hidden">Search ERP...</span>
	</span>

	<div class="ml-auto hidden items-center gap-1 sm:flex">
		<kbd
			class="inline-flex items-center gap-0.5 rounded-md border border-border/80 bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-text-muted shadow-2xs group-hover:border-border-strong"
		>
			<span class="text-[9px]">⌘</span>K
		</kbd>
	</div>
</button>

<!-- Command Palette Modal -->
{#if open}
	<div
		class="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24"
		role="dialog"
		aria-modal="true"
		aria-label="Global search"
	>
		<!-- Backdrop -->
		<button
			type="button"
			class="fixed inset-0 cursor-default appearance-none bg-black/50 transition-opacity outline-none"
			onclick={closeSearch}
			aria-label="Close search"
		></button>

		<!-- Dialog Container -->
		<div
			class="relative mx-4 w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-surface shadow-2xl"
		>
			<!-- Input Header -->
			<div class="flex items-center gap-3 border-b border-border/70 px-4 py-3 bg-surface">
				<Search size={18} class="text-accent shrink-0" />
				<input
					id="global-search-input"
					type="text"
					bind:value={query}
					oninput={onInput}
					class="flex-1 bg-transparent text-sm font-medium text-text-primary placeholder:text-text-muted focus:outline-none"
					placeholder="Search medicines, generic salt, batch, customer, supplier, invoice..."
					autocomplete="off"
					aria-autocomplete="list"
				/>

				{#if loading}
					<Loader2 size={16} class="animate-spin text-accent shrink-0" />
				{:else if query}
					<button
						onclick={() => {
							query = '';
							results = [];
						}}
						class="rounded p-1 text-text-muted hover:bg-surface-hover hover:text-text-primary transition-colors"
						aria-label="Clear query"
					>
						<X size={16} />
					</button>
				{/if}

				<button
					type="button"
					onclick={closeSearch}
					aria-label="Close search"
					class="rounded p-1 text-text-muted hover:bg-surface-hover hover:text-text-primary"
				>
					ESC
				</button>
			</div>

			<div class="max-h-96 overflow-y-auto p-2" role="listbox">
				{#if loading}
					<div class="flex items-center justify-center p-8 text-text-muted">
						<Loader2 class="h-6 w-6 animate-spin" />
					</div>
				{:else if query.trim().length > 0 && query.trim().length < 2}
					<div class="p-8 text-center text-sm text-text-muted">
						Type at least 2 characters to search...
					</div>
				{:else if query.trim().length >= 2 && results.length === 0}
					<div class="p-8 text-center text-sm text-text-muted">
						No results found for "{query}"
					</div>
				{:else if results.length > 0}
					<div class="mt-1 space-y-1">
						{#each results as result, idx (result.href)}
							<button
								type="button"
								role="option"
								aria-selected={idx === activeIndex}
								class="flex w-full items-center gap-3 rounded-md p-3 text-left transition-colors {idx ===
								activeIndex
									? 'bg-accent-light text-text-primary'
									: 'hover:bg-surface-hover'}"
								onmouseenter={() => (activeIndex = idx)}
								onclick={() => selectResult(result.href)}
								onmouseenter={() => (selectedIndex = i)}
							>
								<!-- Icon Badge -->
								<div
									class="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-secondary text-text-secondary"
								>
									<result.icon size={18} />
								</div>

								<!-- Title and Subtitle -->
								<div class="flex-1 min-w-0">
									<div class="flex items-center gap-2">
										<h4 class="truncate text-xs font-semibold text-text-primary group-hover:text-accent transition-colors">
											{result.title}
										</h4>
										<span class="rounded px-1.5 py-0.2 text-[9px] font-bold uppercase border {badgeInfo.color}">
											{badgeInfo.label}
										</span>
									</div>
									<p class="truncate text-[11px] text-text-muted mt-0.5">
										{result.subtitle}
									</p>
								</div>

								<!-- Meta tag or Action Arrow -->
								<div class="flex items-center gap-2 shrink-0">
									{#if result.meta}
										<span class="hidden sm:inline-block font-mono text-[10px] font-semibold text-text-muted bg-surface-secondary px-1.5 py-0.5 rounded border border-border">
											{result.meta}
										</span>
									{/if}
									<CornerDownLeft
										size={14}
										class="transition-opacity {isSelected ? 'opacity-100 text-accent' : 'opacity-0'}"
									/>
								</div>
							</button>
						{/each}
					</div>
				{:else}
					<div class="p-8 text-center text-sm text-text-muted">
						Start typing to search... Use ↑/↓ and Enter to navigate.
					</div>
				{/if}
			</div>

			<!-- Footer Helper Bar -->
			<div class="flex items-center justify-between border-t border-border/70 bg-surface-secondary/50 px-4 py-2 text-[11px] text-text-muted">
				<div class="flex items-center gap-3">
					<span class="flex items-center gap-1">
						<kbd class="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[9px]">↑</kbd>
						<kbd class="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[9px]">↓</kbd>
						<span class="hidden sm:inline">Navigate</span>
					</span>
					<span class="flex items-center gap-1">
						<kbd class="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[9px]">↵</kbd>
						<span class="hidden sm:inline">Select</span>
					</span>
					<span class="flex items-center gap-1">
						<kbd class="rounded border border-border bg-surface px-1 py-0.5 font-mono text-[9px]">ESC</kbd>
						<span class="hidden sm:inline">Close</span>
					</span>
				</div>
				<div class="font-medium text-text-muted">
					{#if results.length > 0}
						{filteredResults.length} matches
					{:else}
						MedStock ERP
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}
