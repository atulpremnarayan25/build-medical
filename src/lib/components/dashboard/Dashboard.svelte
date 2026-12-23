<script lang="ts">
	import { onMount } from 'svelte';
	import {
		saleService,
		purchaseService,
		batchService,
		customerService,
		supplierService
	} from '$lib/services';
	import type { Sale, Purchase } from '$lib/types';
	import { LoadingState, EmptyState, Badge, Button } from '$lib/components/common';
	import DashboardSkeleton from './DashboardSkeleton.svelte';
	import {
		TrendingUp,
		ShoppingCart,
		AlertTriangle,
		Clock,
		PackageOpen,
		ArrowUpRight,
		ArrowDownRight,
		CreditCard,
		Plus,
		Package,
		UserPlus,
		Truck,
		Receipt,
		ArrowRight,
		SlidersHorizontal,
		Shield
	} from '@lucide/svelte';
	import { goto } from '$app/navigation';

	// Dashboard state
	let loading = $state(true);
	let error = $state<string | null>(null);

	let summary = $state({
		todaySalesCount: 0,
		todaySalesTotal: 0,
		todayPurchasesCount: 0,
		todayPurchasesTotal: 0,
		receivables: 0,
		payables: 0,
		itemsSold: 0
	});

	let recentSales = $state<Sale[]>([]);
	let recentPurchases = $state<Purchase[]>([]);

	let stockAlerts = $state({
		lowStock: 0,
		outOfStock: 0,
		nearExpiry: 0,
		expired: 0
	});

	onMount(async () => {
		try {
			loading = true;

			// Fetch metrics in parallel
			const [
				salesDashboard,
				purchasesDashboard,
				recentSalesPage,
				recentPurchasesPage,
				lowStock,
				expired,
				expiring,
				outOfStockCount
			] = await Promise.all([
				saleService.getDashboardSummary(),
				purchaseService.getDashboardSummary(),
				saleService.getPaginatedSales({ page: 1, limit: 5 }),
				purchaseService.getPaginatedPurchases({ page: 1, limit: 5 }),
				batchService.getLowStockBatches(10),
				batchService.getExpiredBatches(),
				batchService.getExpiringBatches(90),
				batchService.getOutOfStockProductCount()
			]);

			summary = {
				todaySalesCount: salesDashboard.todaySalesCount,
				todaySalesTotal: salesDashboard.todaySalesTotal,
				todayPurchasesCount: purchasesDashboard.todayPurchasesCount,
				todayPurchasesTotal: purchasesDashboard.todayPurchasesTotal,
				receivables: salesDashboard.totalReceivables,
				payables: purchasesDashboard.totalPayables,
				itemsSold: salesDashboard.todayItemsSold
			};

			recentSales = recentSalesPage?.items || [];

			recentPurchases = recentPurchasesPage?.items || [];

			stockAlerts = {
				lowStock: lowStock.length,
				outOfStock: outOfStockCount,
				nearExpiry: expiring.length,
				expired: expired.length
			};

			loading = false;
		} catch (e) {
			console.error(e);
			error = 'Failed to load dashboard data.';
			loading = false;
		}
	});
</script>

{#if loading}
	<DashboardSkeleton />
{:else if error}
	<EmptyState title="Error Loading Dashboard" message={error} />
{:else}
	<div class="space-y-5">
		<!-- Page Header & Quick Launch -->
		<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<h1 class="text-xl font-bold text-text-primary">Executive Dashboard</h1>
				<p class="text-xs text-text-muted">
					Real-time pharmacy sales, inventory health, and cash flow
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-2 text-xs">
				<Button variant="primary" size="sm" onclick={() => goto('/sales/new')}>
					<Plus size={14} class="mr-1" />
					<span>+ New Sale (POS)</span>
				</Button>
				<Button variant="secondary" size="sm" onclick={() => goto('/purchases/new')}>
					<Plus size={14} class="mr-1" />
					<span>+ Inward GRN</span>
				</Button>
				<Button variant="outline" size="sm" onclick={() => goto('/inventory/products/new')}>
					<Package size={14} class="mr-1" />
					<span>+ Product</span>
				</Button>
			</div>
		</div>

		<!-- Top Financial KPIs (Styled as reference cards) -->
		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<!-- Today's Sales -->
			<div class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-text-muted">Today's Revenue</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-light text-accent"
					>
						<TrendingUp size={16} />
					</div>
				</div>
				<div class="mt-3">
					<span class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
						₹{summary.todaySalesTotal.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-xs text-slate-500 font-medium">
					{summary.todaySalesCount} invoices ({summary.itemsSold} units)
				</div>
			</div>

			<!-- Today's Purchases -->
			<div class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-slate-500 uppercase tracking-wider">Today's Inward</span>
					<div class="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
						<ShoppingCart size={18} />
					</div>
				</div>
				<div class="mt-3">
					<span class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
						₹{summary.todayPurchasesTotal.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-xs text-slate-500 font-medium">
					{summary.todayPurchasesCount} inward GRNs
				</div>
			</div>

			<!-- Total Receivables -->
			<div class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-text-muted">Customer Receivables</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-success-light text-success"
					>
						<ArrowDownRight size={16} />
					</div>
				</div>
				<div class="mt-3">
					<span class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
						₹{summary.receivables.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-[11px] text-text-muted">Pending customer credit collection</div>
			</div>

			<!-- Total Payables -->
			<div class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs hover:shadow-md transition-shadow">
				<div class="flex items-center justify-between">
					<span class="text-xs font-semibold text-text-muted">Supplier Payables</span>
					<div
						class="flex h-8 w-8 items-center justify-center rounded-lg bg-warning-light text-warning"
					>
						<ArrowUpRight size={16} />
					</div>
				</div>
				<div class="mt-3">
					<span class="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
						₹{summary.payables.toLocaleString('en-IN', {
							minimumFractionDigits: 2,
							maximumFractionDigits: 2
						})}
					</span>
				</div>
				<div class="mt-1 text-[11px] text-text-muted">Outstanding dues to distributors</div>
			</div>
		</div>

		<!-- Middle layer: Stock Alerts & Quick Actions (Axiscare Card Style) -->
		<div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
			<!-- Stock Alerts Panel (Approx 70% width) -->
			<div class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-8 flex flex-col justify-between">
				<div class="flex items-center justify-between mb-4">
					<div class="flex items-center gap-2">
						<AlertTriangle size={16} class="text-warning" />
						<h3 class="text-xs font-bold tracking-wider text-text-primary uppercase">
							Stock & Compliance Radar
						</h3>
					</div>
					<a
						href="/inventory/batches"
						class="flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
					>
						<span>Batches View</span>
						<ArrowRight size={12} />
					</a>
				</div>

				<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
					<!-- Out of stock -->
					<a
						href="/inventory/products"
						class="flex flex-col items-center justify-center rounded-2xl border border-red-200/80 bg-red-50/70 py-4 px-3 text-center transition-all hover:bg-red-100/80 hover:shadow-xs group"
					>
						<div class="mb-1.5 flex h-9 w-9 items-center justify-center rounded-xl bg-red-100 text-red-600 group-hover:scale-110 transition-transform">
							<AlertTriangle size={18} />
						</div>
						<span class="font-mono text-2xl font-extrabold text-red-700 tabular-nums">
							{stockAlerts.outOfStock}
						</span>
						<span class="mt-1 text-[10px] font-bold tracking-wider text-red-600 uppercase">
							OUT OF STOCK
						</span>
					</a>

					<!-- Low stock -->
					<a
						href="/inventory/batches"
						class="flex flex-col items-center justify-center rounded-2xl border border-amber-200/80 bg-amber-50/70 py-4 px-3 text-center transition-all hover:bg-amber-100/80 hover:shadow-xs group"
					>
						<div class="mb-1.5 flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 group-hover:scale-110 transition-transform">
							<PackageOpen size={18} />
						</div>
						<span class="font-mono text-2xl font-extrabold text-amber-800 tabular-nums">
							{stockAlerts.lowStock}
						</span>
						<span class="mt-1 text-[10px] font-bold tracking-wider text-amber-700 uppercase">
							LOW STOCK
						</span>
					</a>

					<!-- Near Expiry -->
					<a
						href="/inventory/batches"
						class="flex flex-col items-center justify-center rounded-2xl border border-orange-200/80 bg-orange-50/70 py-4 px-3 text-center transition-all hover:bg-orange-100/80 hover:shadow-xs group"
					>
						<div class="mb-1.5 flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-700 group-hover:scale-110 transition-transform">
							<Clock size={18} />
						</div>
						<span class="font-mono text-2xl font-extrabold text-orange-800 tabular-nums">
							{stockAlerts.nearExpiry}
						</span>
						<span class="mt-1 text-[10px] font-bold tracking-wider text-orange-700 uppercase">
							NEAR EXPIRY
						</span>
					</a>

					<!-- Expired -->
					<a
						href="/inventory/batches"
						class="flex flex-col items-center justify-center rounded-2xl border border-rose-200/80 bg-rose-50/70 py-4 px-3 text-center transition-all hover:bg-rose-100/80 hover:shadow-xs group"
					>
						<div class="mb-1.5 flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700 group-hover:scale-110 transition-transform">
							<AlertTriangle size={18} />
						</div>
						<span class="font-mono text-2xl font-extrabold text-rose-800 tabular-nums">
							{stockAlerts.expired}
						</span>
						<span class="mt-1 text-[10px] font-bold tracking-wider text-rose-700 uppercase">
							EXPIRED
						</span>
					</a>
				</div>
			</div>

			<!-- Quick Actions Panel -->
			<div class="rounded-xl border border-border bg-surface shadow-2xs">
				<div class="border-b border-border px-4 py-3">
					<h3 class="text-xs font-bold tracking-wider text-text-primary uppercase">
						Operational Shortcuts
					</h3>
				</div>
				<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
					<a
						href="/customers/new"
						class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-900 active:scale-98"
					>
						<div class="flex items-center gap-2.5">
							<div class="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
								<UserPlus size={14} />
							</div>
							<span>Add New Client / Clinic</span>
						</div>
						<ArrowRight size={13} class="text-slate-400" />
					</a>

					<a
						href="/suppliers/new"
						class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-900 active:scale-98"
					>
						<div class="flex items-center gap-2.5">
							<div class="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
								<Truck size={14} />
							</div>
							<span>Add Pharma Supplier</span>
						</div>
						<ArrowRight size={13} class="text-slate-400" />
					</a>

					<a
						href="/payments/receive"
						class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-emerald-900 active:scale-98"
					>
						<div class="flex items-center gap-2.5">
							<div class="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
								<CreditCard size={14} />
							</div>
							<span>Record Payment Receipt</span>
						</div>
						<ArrowRight size={13} class="text-slate-400" />
					</a>

					<a
						href="/inventory/stock-adjustments/new"
						class="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-all hover:border-purple-300 hover:bg-purple-50/50 hover:text-purple-900 active:scale-98"
					>
						<div class="flex items-center gap-2.5">
							<div class="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-100 text-purple-700">
								<SlidersHorizontal size={14} />
							</div>
							<span>Stock Adjustment / Audit</span>
						</div>
						<ArrowRight size={13} class="text-slate-400" />
					</a>
				</div>
			</div>
		</div>

		<!-- Bottom layer: Recent Sales & Recent Purchases Grid -->
		<div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
			<!-- Recent Sales Card -->
			<div class="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
				<div class="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
					<div class="flex items-center gap-2">
						<Receipt size={16} class="text-accent" />
						<h3 class="text-xs font-bold tracking-wider text-text-primary uppercase">
							Recent Invoices
						</h3>
					</div>
					<a href="/sales" class="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-700 transition-colors">
						<span>View All</span>
						<ArrowRight size={12} />
					</a>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full text-left text-xs">
						<thead
							class="border-b border-border bg-surface-secondary text-[11px] font-semibold text-text-muted uppercase"
						>
							<tr>
								<th class="px-4 py-3">INV NO</th>
								<th class="px-4 py-3">CUSTOMER / CLIENT</th>
								<th class="px-4 py-3 text-right">AMOUNT</th>
								<th class="px-4 py-3 text-center">STATUS</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-100">
							{#if recentSales.length === 0}
								<tr>
									<td colspan="4" class="px-4 py-6 text-center text-text-muted"
										>No recent sales recorded.</td
									>
								</tr>
							{:else}
								{#each recentSales as sale (sale.id)}
									<tr
										class="cursor-pointer transition-colors hover:bg-surface-hover"
										onclick={() => goto(`/sales/${sale.id}`)}
									>
										<td class="px-3 py-2.5 font-mono font-bold whitespace-nowrap text-accent"
											>{sale.invoiceNumber}</td
										>
										<td class="max-w-[140px] truncate px-3 py-2.5 font-medium text-text-primary">
											{sale.customerName || sale.customerId || 'Walk-in'}
										</td>
										<td
											class="px-3 py-2.5 text-right font-mono font-bold text-text-primary tabular-nums"
										>
											₹{sale.grandTotal.toFixed(2)}
										</td>
										<td class="px-4 py-3 text-center">
											<Badge
												variant={sale.status === 'cancelled'
													? 'danger'
													: sale.paymentStatus === 'paid'
														? 'success'
														: sale.paymentStatus === 'partial'
															? 'warning'
															: 'danger'}
												size="sm"
												dot
											>
												{sale.status === 'cancelled' ? 'cancelled' : sale.paymentStatus}
											</Badge>
										</td>
									</tr>
								{/each}
							{/if}
						</tbody>
					</table>
				</div>
			</div>

			<!-- Recent Purchases Card -->
			<div class="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
				<div class="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
					<div class="flex items-center gap-2">
						<ShoppingCart size={16} class="text-info" />
						<h3 class="text-xs font-bold tracking-wider text-text-primary uppercase">
							Recent Inward Purchases
						</h3>
					</div>
					<a href="/purchases" class="text-xs font-semibold text-accent hover:underline">View All</a
					>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full text-left text-xs">
						<thead
							class="border-b border-border bg-surface-secondary text-[11px] font-semibold text-text-muted uppercase"
						>
							<tr>
								<th class="px-4 py-3">GRN NO</th>
								<th class="px-4 py-3">PHARMA SUPPLIER</th>
								<th class="px-4 py-3 text-right">AMOUNT</th>
								<th class="px-4 py-3 text-center">STATUS</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-100">
							{#if recentPurchases.length === 0}
								<tr>
									<td colspan="4" class="px-4 py-6 text-center text-text-muted"
										>No recent inward purchases.</td
									>
								</tr>
							{:else}
								{#each recentPurchases as purchase (purchase.id)}
									<tr
										class="cursor-pointer transition-colors hover:bg-surface-hover"
										onclick={() => goto(`/purchases/${purchase.id}`)}
									>
										<td class="px-3 py-2.5 font-mono font-bold whitespace-nowrap text-info"
											>{purchase.invoiceNumber}</td
										>
										<td class="max-w-[140px] truncate px-3 py-2.5 font-medium text-text-primary">
											{purchase.supplierName || purchase.supplierId || 'Supplier'}
										</td>
										<td
											class="px-3 py-2.5 text-right font-mono font-bold text-text-primary tabular-nums"
										>
											₹{purchase.grandTotal.toFixed(2)}
										</td>
										<td class="px-4 py-3 text-center">
											<Badge
												variant={purchase.status === 'cancelled'
													? 'danger'
													: purchase.paymentStatus === 'paid'
														? 'success'
														: purchase.paymentStatus === 'partial'
															? 'warning'
															: 'danger'}
												size="sm"
												dot
											>
												{purchase.status === 'cancelled' ? 'cancelled' : purchase.paymentStatus}
											</Badge>
										</td>
									</tr>
								{/each}
							{/if}
						</tbody>
					</table>
				</div>
			</div>
		</div>
	</div>
{/if}
