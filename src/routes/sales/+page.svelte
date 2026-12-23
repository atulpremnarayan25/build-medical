<script lang="ts">
	import { onMount } from 'svelte';
	import { saleService } from '$lib/services/index.js';
	import type { Sale } from '$lib/types/index.js';
	import {
		PageHeader,
		LoadingState,
		EmptyState,
		Badge,
		Button
	} from '$lib/components/common/index.js';
	import DataTable from '$lib/components/tables/DataTable.svelte';
	import Pagination from '$lib/components/tables/Pagination.svelte';
	import {
		Search,
		Plus,
		TrendingUp,
		Receipt,
		CreditCard,
		ShieldAlert,
		FileText,
		Filter,
		CheckCircle2,
		Clock,
		AlertCircle,
		ArrowUpRight,
		Eye,
		Printer,
		ShoppingBag
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';

	let loading = $state(true);
	let error = $state<string | null>(null);
	let sales = $state<Sale[]>([]);

	let searchQuery = $state('');
	let statusFilter = $state<string>('all');
	let saleTypeFilter = $state<string>('all');

	let currentPage = $state(1);
	const itemsPerPage = 15;

	// Computed KPIs (exclude cancelled invoices from monetary totals)
	let activeSales = $derived(sales.filter((s) => (s as any).status !== 'cancelled'));
	let totalSalesAmount = $derived(activeSales.reduce((acc, s) => acc + (s.grandTotal || 0), 0));
	let totalPaidAmount = $derived(activeSales.reduce((acc, s) => acc + (s.paidAmount || 0), 0));
	let totalPendingAmount = $derived(activeSales.reduce((acc, s) => acc + (s.dueAmount || 0), 0));
	let h1SalesCount = $derived(activeSales.filter((s) => s.notes && s.notes.includes('H1')).length);
	let onlineOrdersCount = $derived(
		activeSales.filter(
			(s) =>
				(s as any).status === 'online_pending' ||
				(s.notes && s.notes.includes('[Online Storefront Order]'))
		).length
	);

	let filteredSales = $derived.by(() => {
		let list = sales;
		if (searchQuery.trim()) {
			const query = searchQuery.toLowerCase();
			list = list.filter(
				(s) =>
					(s.invoiceNumber || '').toLowerCase().includes(query) ||
					(s.customerName || '').toLowerCase().includes(query) ||
					(s.notes && s.notes.toLowerCase().includes(query))
			);
		}
		if (statusFilter === 'online_pending') {
			list = list.filter(
				(s) =>
					(s as any).status === 'online_pending' ||
					(s.notes && s.notes.includes('[Online Storefront Order]'))
			);
		} else if (statusFilter !== 'all') {
			list = list.filter((s) => s.paymentStatus === statusFilter);
		}
		if (saleTypeFilter !== 'all') {
			list = list.filter((s) => (s.saleType || 'retail') === saleTypeFilter);
		}
		return list;
	});

	let paginatedSales = $derived(
		filteredSales.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
	);

	let totalPages = $derived(Math.ceil(filteredSales.length / itemsPerPage));

	onMount(async () => {
		try {
			const result = await saleService.getSales();
			sales = result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
			loading = false;
		} catch (e) {
			console.error(e);
			error = 'Failed to load sales history';
			loading = false;
		}
	});

	$effect(() => {
		if (searchQuery !== undefined || statusFilter !== undefined || saleTypeFilter !== undefined) {
			currentPage = 1;
		}
	});

	function handleRowClick(sale: Sale) {
		goto(`/sales/${sale.id}`);
	}
</script>

<div class="space-y-5">
	<!-- Page Header -->
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-xl font-bold text-text-primary">Sales & Invoicing Hub</h1>
			<p class="text-xs text-text-muted">
				Overview of invoices, cash receipts, and customer ledgers
			</p>
		</div>
		<div class="flex items-center gap-2">
			<Button variant="primary" aria-label="New Sale" onclick={() => goto('/sales/new')}>
				<Plus size={16} class="mr-1.5" />
				<span>+ New Sale (POS)</span>
			</Button>
		</div>
	</div>

	<!-- Executive KPI Cards -->
	<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
		<!-- Total Revenue -->
		<div class="bezel-outer">
			<div class="bezel-inner p-4">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-text-muted">Total Sales Revenue</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-light/50 text-accent"
					>
						<TrendingUp size={16} />
					</div>
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="font-mono text-2xl font-black text-text-primary tabular-nums">
						₹{totalSalesAmount.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-[11px] text-text-muted">
					{sales.length} total invoices generated
				</div>
			</div>
		</div>

		<!-- Cash & UPI Collected -->
		<div class="bezel-outer">
			<div class="bezel-inner p-4">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-text-muted">Realized Collections</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-success-light text-success"
					>
						<CheckCircle2 size={16} />
					</div>
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="font-mono text-2xl font-black text-success tabular-nums">
						₹{totalPaidAmount.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-[11px] text-text-muted">Cash, Bank & UPI settlements</div>
			</div>
		</div>

		<!-- Credit / Outstanding Added -->
		<div class="bezel-outer">
			<div class="bezel-inner p-4">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-text-muted">Credit Due (Ledgers)</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-warning-light text-warning"
					>
						<CreditCard size={16} />
					</div>
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="font-mono text-2xl font-black text-warning tabular-nums">
						₹{totalPendingAmount.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-[11px] text-text-muted">Receivables pending collection</div>
			</div>
		</div>

		<!-- Controlled / Schedule H1 Invoices -->
		<div class="bezel-outer">
			<div class="bezel-inner p-4">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-schedule-h1">Regulated Bills (H1/X)</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-schedule-h1-light text-schedule-h1"
					>
						<ShieldAlert size={16} />
					</div>
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="font-mono text-2xl font-black text-schedule-h1 tabular-nums">
						{h1SalesCount}
					</span>
				</div>
				<div class="mt-1 text-[11px] text-text-muted">Statutory doctor & patient logged</div>
			</div>
		</div>
	</div>

	<!-- Online Orders Notification Banner -->
	{#if onlineOrdersCount > 0}
		<div class="flex items-center justify-between rounded-xl border border-warning/40 bg-warning-light/30 px-4 py-2.5 text-xs text-warning shadow-2xs">
			<div class="flex items-center gap-2 font-semibold">
				<ShoppingBag size={16} class="text-warning animate-bounce" />
				<span>{onlineOrdersCount} incoming online storefront {onlineOrdersCount === 1 ? 'order' : 'orders'} pending counter fulfillment</span>
			</div>
			<button
				onclick={() => {
					statusFilter = 'online_pending';
				}}
				class="font-bold underline text-warning hover:opacity-80 cursor-pointer"
			>
				Filter Online Orders &rarr;
			</button>
		</div>
	{/if}

	<!-- Filters & Quick Search Toolbar -->
	<div
		class="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
	>
		<div class="relative w-full sm:max-w-md">
			<div
				class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
			>
				<Search size={16} />
			</div>
			<input
				type="text"
				bind:value={searchQuery}
				placeholder="Search by invoice number, customer, doctor..."
				class="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-4 pl-10 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-500/20 focus:outline-none transition-all"
			/>
		</div>

		<div class="flex flex-wrap items-center gap-2.5">
			<!-- Payment Status Filter -->
			<select
				bind:value={statusFilter}
				class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none transition-all shadow-2xs cursor-pointer"
			>
				<option value="all">All Payment Statuses</option>
				{#if onlineOrdersCount > 0}
					<option value="online_pending">🛒 Online Storefront Orders ({onlineOrdersCount})</option>
				{/if}
				<option value="paid">Paid</option>
				<option value="partial">Partial</option>
				<option value="unpaid">Unpaid / Credit</option>
			</select>

			<!-- Sale Type Filter -->
			<select
				bind:value={saleTypeFilter}
				class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none transition-all shadow-2xs cursor-pointer"
			>
				<option value="all">All Sale Types</option>
				<option value="retail">Retail (B2C)</option>
				<option value="wholesale">Wholesale (B2B)</option>
			</select>
		</div>
	</div>

	<!-- Main Data Grid Table -->
	{#if loading}
		<LoadingState message="Loading sales history..." />
	{:else if error}
		<EmptyState title="Error Loading Invoices" message={error} />
	{:else if sales.length === 0}
		<EmptyState
			title="No Sales Recorded"
			message="Create your first billing invoice to view sales history."
		>
			{#snippet action()}
				<Button variant="primary" onclick={() => goto('/sales/new')}>+ New Sale (POS)</Button>
			{/snippet}
		</EmptyState>
	{:else if filteredSales.length === 0}
		<EmptyState
			title="No Matching Invoices"
			message="No invoices found matching your search and filter criteria."
		/>
	{:else}
		<DataTable
			items={paginatedSales}
			stickyHeader={true}
			columns={[
				{ header: 'Invoice No', align: 'left' },
				{ header: 'Date & Time', align: 'left' },
				{ header: 'Customer', align: 'left' },
				{ header: 'Type', align: 'center' },
				{ header: 'Grand Total (₹)', align: 'right' },
				{ header: 'Paid (₹)', align: 'right' },
				{ header: 'Balance Due (₹)', align: 'right' },
				{ header: 'Payment Status', align: 'center' },
				{ header: 'Actions', align: 'right' }
			]}
		>
			{#snippet row(sale)}
				<!-- Invoice No -->
				<td class="px-4 py-3 whitespace-nowrap">
					<button
						type="button"
						onclick={() => handleRowClick(sale)}
						class="flex items-center gap-1 font-mono text-xs font-bold text-accent hover:underline"
					>
						<span>{sale.invoiceNumber}</span>
						<ArrowUpRight size={12} class="opacity-0 transition-opacity group-hover:opacity-100" />
					</button>
				</td>

				<!-- Date -->
				<td class="px-4 py-3 whitespace-nowrap text-text-secondary">
					{new Date(sale.date).toLocaleDateString('en-IN', {
						day: '2-digit',
						month: 'short',
						year: 'numeric'
					})}
				</td>

				<!-- Customer -->
				<td class="px-4 py-3">
					<div class="font-semibold text-text-primary">{sale.customerName}</div>
					{#if sale.notes && sale.notes.includes('H1')}
						<div
							class="mt-0.5 inline-flex items-center gap-1 rounded border border-schedule-h1/20 bg-schedule-h1-light px-1.5 py-0.5 text-[11px] font-bold text-schedule-h1"
						>
							<ShieldAlert size={10} />
							<span>H1 Reg</span>
						</div>
					{/if}
				</td>

				<!-- Type -->
				<td class="px-3 py-3 text-center">
					<span
						class="inline-block rounded px-2 py-0.5 text-[11px] font-bold tracking-wider uppercase
							{sale.saleType === 'wholesale'
							? 'bg-info-light text-info'
							: 'border border-border bg-surface-secondary text-text-muted'}"
					>
						{sale.saleType || 'retail'}
					</span>
				</td>

				<!-- Grand Total -->
				<td class="px-4 py-3 text-right font-mono font-bold text-text-primary tabular-nums">
					₹{sale.grandTotal.toFixed(2)}
				</td>

				<!-- Paid -->
				<td class="px-4 py-3 text-right font-mono text-success tabular-nums">
					₹{(sale.paidAmount || 0).toFixed(2)}
				</td>

				<!-- Balance Due -->
				<td
					class="px-4 py-3 text-right font-mono font-semibold tabular-nums
						{(sale.dueAmount || 0) > 0 ? 'text-warning' : 'text-text-muted'}"
				>
					₹{(sale.dueAmount || 0).toFixed(2)}
				</td>

				<!-- Status Badge -->
				<td class="px-3 py-3 text-center">
					<Badge
						variant={sale.status === 'cancelled'
							? 'danger'
							: sale.paymentStatus === 'paid'
								? 'success'
								: sale.paymentStatus === 'partial'
									? 'warning'
									: 'danger'}
						size="sm"
					>
						{sale.status === 'cancelled' ? 'cancelled' : sale.paymentStatus}
					</Badge>
				</td>

				<!-- Actions -->
				<td class="px-4 py-3 text-right">
					<div class="flex items-center justify-end gap-1.5">
						<button
							type="button"
							onclick={() => handleRowClick(sale)}
							class="rounded-md border border-border p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
							title="View invoice details"
						>
							<Eye size={13} />
						</button>
						<button
							type="button"
							onclick={() => handleRowClick(sale)}
							class="rounded-md border border-border p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
							title="Print invoice"
						>
							<Printer size={13} />
						</button>
					</div>
				</td>
			{/snippet}
		</DataTable>

		<!-- Pagination Footer -->
		<div class="mt-3">
			<Pagination
				{currentPage}
				{totalPages}
				totalItems={filteredSales.length}
				{itemsPerPage}
				onPageChange={(page) => (currentPage = page)}
			/>
		</div>
	{/if}
</div>
