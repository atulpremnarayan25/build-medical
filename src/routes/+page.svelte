<script lang="ts">
	import { page } from '$app/state';
	import { Button, ThemeToggle } from '$lib/components/common';
	import { addToast } from '$lib/stores/toastStore.svelte.js';
	import {
		ShieldCheck,
		CheckCircle2,
		Cross,
		Barcode,
		ArrowRight,
		Users,
		FileText,
		Check,
		Send,
		Menu,
		X,
		ShoppingCart,
		Warehouse,
		Package,
		Receipt,
		Cpu,
		Printer,
		Store,
		Phone,
		Mail,
		MapPin,
		Clock
	} from '@lucide/svelte';

	let user = $derived(page.data?.user);
	let mobileMenuOpen = $state(false);
	let headerEl = $state<HTMLElement | null>(null);

	// Store Setup & Counter Hardware Audit Form State
	let storeName = $state('');
	let contactName = $state('');
	let contactPhone = $state('');
	let storeType = $state('Wholesale + Retail (Dual Counter)');
	let terminalCount = $state('2–4 Billing Terminals (LAN Server)');
	let drugLicenseNo = $state('');
	let existingHardware = $state('');
	let isSubmitting = $state(false);
	let auditSubmitted = $state(false);
	let auditReferenceId = $state('');

	function handleWindowKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && mobileMenuOpen) {
			mobileMenuOpen = false;
		}
	}

	function handleWindowClick(e: MouseEvent) {
		if (mobileMenuOpen && headerEl && !headerEl.contains(e.target as Node)) {
			mobileMenuOpen = false;
		}
	}

	async function handleStoreAuditRequest(e: Event) {
		e.preventDefault();
		const cleanStore = storeName.trim();
		const cleanContact = contactName.trim();
		const cleanPhone = contactPhone.trim();
		const phoneDigits = cleanPhone.replace(/\D/g, '');

		if (cleanStore.length < 2 || cleanContact.length < 2) {
			addToast('warning', 'Please enter your store name and contact person name.');
			return;
		}
		if (phoneDigits.length < 10 || phoneDigits.length > 15) {
			addToast('warning', 'Please enter a valid 10-digit mobile or WhatsApp number.');
			return;
		}

		isSubmitting = true;
		try {
			const res = await fetch('/api/public/store-audit', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					storeName: cleanStore,
					contactName: cleanContact,
					contactPhone: cleanPhone,
					storeType,
					terminalCount,
					drugLicenseNo: drugLicenseNo.trim(),
					existingHardware: existingHardware.trim()
				})
			});

			const payload = await res.json().catch(() => ({}));
			if (!res.ok) {
				const errMsg =
					payload?.error?.message ||
					payload?.message ||
					'Unable to record store assessment right now.';
				addToast('error', errMsg);
				return;
			}

			auditReferenceId = payload?.data?.referenceId || 'AUD-LOGGED';
			auditSubmitted = true;
			addToast('success', `Deployment assessment ${auditReferenceId} saved for "${cleanStore}".`);
		} catch {
			addToast('error', 'Network error while saving assessment. Please check your connection.');
		} finally {
			isSubmitting = false;
		}
	}

	function resetAuditForm() {
		storeName = '';
		contactName = '';
		contactPhone = '';
		drugLicenseNo = '';
		existingHardware = '';
		auditReferenceId = '';
		auditSubmitted = false;
	}

	const navLinks = [
		{ label: 'Overview', href: '#overview' },
		{ label: 'Modules', href: '#modules' },
		{ label: 'Workflow', href: '#workflow' },
		{ label: 'Architecture', href: '#architecture' },
		{ label: 'Roles', href: '#roles' },
		{ label: 'Deployment Audit', href: '#audit' }
	];

	const modules = [
		{
			title: 'Keyboard-First POS Billing',
			desc: 'Sub-2-second counter billing with barcode wedge support, F2 search, scheme calculation (10+1), and split Cash/UPI/Khata tender.',
			icon: ShoppingCart,
			tag: 'POS • BILLING',
			href: '/sales/new',
			highlight: false
		},
		{
			title: 'FEFO Batch & Expiry Control',
			desc: 'Server-authoritative First-Expiry-First-Out batch allocation. Expired stock lots are locked at checkout with 90-day near-expiry alerts.',
			icon: Warehouse,
			tag: 'FEFO • CORE',
			href: '/inventory/batches',
			highlight: true
		},
		{
			title: 'Dual-Party Khata & Ledgers',
			desc: 'Chronological running receivables and supplier payables with credit limits, FIFO voucher settlement, and CSV statement exports.',
			icon: Users,
			tag: 'KHATA • LEDGER',
			href: '/customers',
			highlight: false
		},
		{
			title: 'Inward GRN & Multi-Unit Stock',
			desc: 'Record distributor bills with batch numbers, MRP, purchase rates, free-goods schemes, and Box/Strip/Unit conversion ratios.',
			icon: Package,
			tag: 'GRN • INWARD',
			href: '/purchases/new',
			highlight: false
		},
		{
			title: 'Schedule H1 & Form 35 Register',
			desc: 'Mandatory prescriber name, registration number, and patient tracking on Schedule H/H1/X drugs with inspectorate-ready Form 35 logs.',
			icon: ShieldCheck,
			tag: 'STATUTORY • H1',
			href: '/reports/schedule-h1',
			highlight: false,
			statutory: true
		},
		{
			title: 'GSTR-1 & Storefront Engine',
			desc: 'Integer-paise CGST/SGST/IGST calculations, Table 4/7/12 GSTR-1 exports, and multi-tenant B2B/retail order storefront (/shop).',
			icon: Store,
			tag: 'GST • MULTI-STORE',
			href: '/reports/gst',
			highlight: false
		}
	];

	const architectureSpecs = [
		{
			title: 'LAN Store Server (Offline-First)',
			desc: 'Local PostgreSQL engine keeps 4–10 counter terminals billing at zero network latency during broadband outages.',
			icon: Cpu,
			tag: 'OFFLINE RESILIENT'
		},
		{
			title: 'Tuned for 4 GB RAM Counter PCs',
			desc: 'Zero heavy runtime bloat, dense 1366×768-friendly tables, skeleton UI with zero layout shift, and native browser rendering.',
			icon: CheckCircle2,
			tag: 'LOW-SPEC HARDWARE'
		},
		{
			title: 'Thermal Print & Barcode Wedge',
			desc: 'Print-ready GST tax invoices, HSN summaries, and USB/Bluetooth HID barcode scanner detection without proprietary drivers.',
			icon: Printer,
			tag: 'COUNTER READY'
		},
		{
			title: 'Multi-Tenant Sync & Gzip Backups',
			desc: 'Composite tenant isolation, transactional sync outbox replication, and one-click compressed SQL backups with retention.',
			icon: FileText,
			tag: 'DATA INTEGRITY'
		}
	];

	const rolesList = [
		{
			name: 'Store Owner / Stockist Admin',
			role: 'Proprietor & Financial Controller',
			image: '/images/hero-doctor.jpg',
			badge: 'owner_admin',
			metric: 'GSTR-1 & Audit Trail',
			desc: 'Full control over gross margins, party credit limits, stock adjustments, statutory audit logs, backups, and staff RBAC.'
		},
		{
			name: 'Counter Biller / Cashier',
			role: 'High-Speed Retail & Wholesale Desk',
			image: '/images/doctor-2.jpg',
			badge: 'biller',
			metric: '< 2s Invoice Cycle',
			desc: 'Keyboard-driven POS terminal with instant barcode scan, automatic FEFO lot selection, and thermal GST receipt printing.'
		},
		{
			name: 'Warehouse & GRN Controller',
			role: 'Inward Stock & Expiry Auditor',
			image: '/images/doctor-1.jpg',
			badge: 'Inventory & Batches',
			metric: 'Zero Expired Sales',
			desc: 'Verifies supplier inward GRNs, batch MRP/rates, rack stocktakes, damage write-offs, and <90-day near-expiry returns.'
		},
		{
			name: 'Wholesale Chemist Account',
			role: 'B2B Retailer & Credit Party',
			image: '/images/doctor-3.jpg',
			badge: 'GST & DL Verified',
			metric: 'Khata Credit Terms',
			desc: 'Registered pharmacy client with verified Drug License and GSTIN receiving B2B tax invoices and running Khata statements.'
		}
	];
</script>

<svelte:window onkeydown={handleWindowKeydown} onclick={handleWindowClick} />

<svelte:head>
	<title>MedStock ERP — Wholesale & Retail Pharmaceutical Management</title>
	<meta
		name="description"
		content="Offline-first wholesale and retail pharmaceutical ERP with FEFO batch expiry control, keyboard-first POS billing, dual-party Khata ledgers, Schedule H1 Form 35 registers, and GSTR-1 filings."
	/>
</svelte:head>

<div class="flex min-h-screen flex-col bg-surface-secondary text-text-primary">
	<!-- Sticky Header -->
	<header
		bind:this={headerEl}
		class="sticky top-0 z-50 border-b border-border bg-surface/95 backdrop-blur-sm"
	>
		<div class="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
			<a href="/" class="flex items-center gap-2.5">
				<div
					class="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-solid text-white shadow-2xs"
				>
					<Cross class="h-5 w-5" />
				</div>
				<div class="flex flex-col">
					<span class="text-base leading-none font-bold tracking-tight text-text-primary">
						MedStock ERP
					</span>
					<span
						class="mt-0.5 font-mono text-[10px] font-semibold tracking-wider text-accent uppercase"
					>
						Wholesale &amp; Retail Pharma
					</span>
				</div>
			</a>

			<!-- Desktop Section Navigation -->
			<nav
				aria-label="Primary landing sections"
				class="hidden items-center gap-6 text-xs font-semibold text-text-secondary lg:flex"
			>
				{#each navLinks as link (link.href)}
					<a href={link.href} class="transition-colors hover:text-accent">{link.label}</a>
				{/each}
			</nav>

			<!-- Right Actions -->
			<div class="flex items-center gap-2.5">
				<ThemeToggle compact={true} />

				{#if user}
					<span class="hidden text-xs font-medium text-text-muted xl:inline-block">
						{user.name}
					</span>
					<a href="/sales/new" class="hidden sm:inline-block">
						<Button variant="secondary" size="sm">Counter POS</Button>
					</a>
					<a href="/dashboard">
						<Button variant="primary" size="sm">Dashboard</Button>
					</a>
				{:else}
					<a
						href="/login"
						class="hidden px-2 text-xs font-semibold text-text-secondary transition-colors hover:text-accent sm:inline-block"
					>
						Sign In
					</a>
					<a href="/register" class="hidden sm:inline-block">
						<Button variant="primary" size="sm">Create Store</Button>
					</a>
				{/if}

				<!-- Mobile Menu Toggle -->
				<button
					type="button"
					class="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-text-secondary transition-colors hover:bg-surface-hover lg:hidden"
					onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
					aria-expanded={mobileMenuOpen}
					aria-controls="landing-mobile-drawer"
					aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
				>
					{#if mobileMenuOpen}
						<X size={18} />
					{:else}
						<Menu size={18} />
					{/if}
				</button>
			</div>
		</div>

		<!-- Mobile Navigation Drawer -->
		{#if mobileMenuOpen}
			<div
				id="landing-mobile-drawer"
				class="border-t border-border bg-surface px-4 pt-3 pb-4 lg:hidden"
			>
				<nav aria-label="Mobile landing navigation" class="flex flex-col gap-1">
					{#each navLinks as link (link.href)}
						<a
							href={link.href}
							onclick={() => (mobileMenuOpen = false)}
							class="rounded-md px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
						>
							{link.label}
						</a>
					{/each}
				</nav>
				<div class="mt-3 flex flex-col gap-2 border-t border-border pt-3 sm:hidden">
					{#if user}
						<a href="/dashboard" onclick={() => (mobileMenuOpen = false)}>
							<Button variant="primary" size="sm" class="w-full">Open Dashboard</Button>
						</a>
						<a href="/sales/new" onclick={() => (mobileMenuOpen = false)}>
							<Button variant="secondary" size="sm" class="w-full">Launch Counter POS</Button>
						</a>
					{:else}
						<a href="/register" onclick={() => (mobileMenuOpen = false)}>
							<Button variant="primary" size="sm" class="w-full">Create Stockist Account</Button>
						</a>
						<a href="/login" onclick={() => (mobileMenuOpen = false)}>
							<Button variant="secondary" size="sm" class="w-full">Staff Sign In</Button>
						</a>
					{/if}
				</div>
			</div>
		{/if}
	</header>

	<main class="flex-1">
		<!-- HERO SECTION: Clinical Console Value Prop + Live POS Terminal Preview -->
		<section class="border-b border-border bg-surface">
			<div
				class="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:px-8 lg:py-20"
			>
				<!-- Left Column -->
				<div class="lg:col-span-6">
					<div
						class="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent-light px-3 py-1 text-xs font-semibold text-accent"
					>
						<ShieldCheck class="h-3.5 w-3.5" />
						<span>Offline-First LAN Appliance • Rule 65 &amp; GSTR-1 Ready</span>
					</div>

					<h1
						class="text-3xl leading-tight font-extrabold tracking-tight text-text-primary sm:text-4xl lg:text-5xl"
					>
						Wholesale &amp; Retail
						<span class="block text-accent">Pharma Stockist ERP</span>
					</h1>

					<p class="mt-4 max-w-xl text-sm leading-relaxed text-text-secondary">
						Engineered for Indian pharmaceutical distributors and high-volume chemist counters.
						Keyboard-first POS billing, strict FEFO batch expiry locking, dual-party Khata ledgers,
						Schedule H1 compliance, and integer-paise GST precision.
					</p>

					<div class="mt-7 flex flex-col gap-3 sm:flex-row">
						{#if user}
							<a href="/dashboard">
								<Button variant="primary" size="lg" class="w-full sm:w-auto">
									<span>Open Store Dashboard</span>
									<ArrowRight class="h-4 w-4" />
								</Button>
							</a>
							<a href="/sales/new">
								<Button variant="secondary" size="lg" class="w-full sm:w-auto">
									<span>Launch Billing POS</span>
								</Button>
							</a>
						{:else}
							<a href="/register">
								<Button variant="primary" size="lg" class="w-full sm:w-auto">
									<span>Create Stockist Account</span>
									<ArrowRight class="h-4 w-4" />
								</Button>
							</a>
							<a href="/login">
								<Button variant="secondary" size="lg" class="w-full sm:w-auto">Staff Sign In</Button
								>
							</a>
						{/if}
					</div>

					<div class="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-text-muted">
						<span class="inline-flex items-center gap-1.5">
							<CheckCircle2 class="h-3.5 w-3.5 text-success" />
							<span>Zero-Internet LAN Billing</span>
						</span>
						<span class="inline-flex items-center gap-1.5">
							<CheckCircle2 class="h-3.5 w-3.5 text-success" />
							<span>4 GB RAM Counter Optimized</span>
						</span>
						<span class="inline-flex items-center gap-1.5">
							<CheckCircle2 class="h-3.5 w-3.5 text-success" />
							<span>Multi-Tenant Storefront</span>
						</span>
					</div>
				</div>

				<!-- Right Column: Clinical Console POS Terminal Mockup -->
				<div class="lg:col-span-6">
					<div class="bezel-outer">
						<div class="bezel-inner p-4">
							<div class="mb-3 flex items-center justify-between border-b border-border pb-3">
								<div class="flex items-center gap-2">
									<span class="h-2.5 w-2.5 rounded-full bg-danger/80"></span>
									<span class="h-2.5 w-2.5 rounded-full bg-warning/80"></span>
									<span class="h-2.5 w-2.5 rounded-full bg-success/80"></span>
									<span class="ml-1.5 font-mono text-xs font-semibold text-text-primary">
										POS Terminal • Counter 01
									</span>
								</div>
								<div
									class="inline-flex items-center gap-1.5 rounded border border-accent/30 bg-accent-light px-2 py-0.5 font-mono text-[10px] font-semibold text-accent"
								>
									<span class="h-1.5 w-1.5 rounded-full bg-accent"></span>
									<span>FEFO ACTIVE</span>
								</div>
							</div>

							<!-- Barcode Scan Bar -->
							<div
								class="mb-3 flex items-center justify-between rounded-md border border-accent/30 bg-accent-light px-3 py-2 font-mono text-xs text-accent"
							>
								<div class="flex items-center gap-2">
									<Barcode class="h-4 w-4 shrink-0" />
									<span class="font-semibold">SCAN [F1]: 8901030018821</span>
								</div>
								<span
									class="rounded bg-accent-solid px-1.5 py-0.5 text-[10px] font-bold text-white"
								>
									FEFO LOT PICKED
								</span>
							</div>

							<!-- Line Items Grid -->
							<div class="mb-3 overflow-hidden rounded-lg border border-border bg-surface">
								<table class="w-full text-left text-xs tabular-nums">
									<thead
										class="border-b border-border bg-surface-secondary font-mono text-[10px] font-semibold tracking-wider text-text-muted uppercase"
									>
										<tr>
											<th class="px-2.5 py-1.5">Product &amp; Salt</th>
											<th class="px-2 py-1.5 text-center">Batch / Exp</th>
											<th class="px-2 py-1.5 text-right">Qty</th>
											<th class="px-2.5 py-1.5 text-right">Total</th>
										</tr>
									</thead>
									<tbody class="divide-y divide-border-subtle">
										<tr>
											<td class="px-2.5 py-2">
												<div class="font-semibold text-text-primary">Dolo-650 Tablet</div>
												<div class="text-[10px] text-text-muted">
													Paracetamol 650mg • Micro Labs
												</div>
											</td>
											<td class="px-2 py-2 text-center font-mono text-[11px]">
												<span class="text-text-secondary">DL-9082</span>
												<span class="block text-[10px] text-success">08/2027</span>
											</td>
											<td class="px-2 py-2 text-right font-mono font-medium">20</td>
											<td class="px-2.5 py-2 text-right font-mono font-semibold text-text-primary">
												₹650.00
											</td>
										</tr>
										<tr class="bg-schedule-h1-light">
											<td class="px-2.5 py-2">
												<div class="flex items-center gap-1.5">
													<span class="font-semibold text-text-primary">Augmentin 625 Duo</span>
													<span
														class="rounded bg-schedule-h1-solid px-1 py-0.5 font-mono text-[9px] font-bold text-white"
													>
														H1
													</span>
												</div>
												<div class="text-[10px] font-medium text-schedule-h1">
													Rx: Dr. R. Sharma (MCI-44819)
												</div>
											</td>
											<td class="px-2 py-2 text-center font-mono text-[11px]">
												<span class="text-text-secondary">AX-4411</span>
												<span class="block text-[10px] text-warning">02/2027</span>
											</td>
											<td class="px-2 py-2 text-right font-mono font-medium">10</td>
											<td class="px-2.5 py-2 text-right font-mono font-semibold text-text-primary">
												₹1,280.00
											</td>
										</tr>
										<tr>
											<td class="px-2.5 py-2">
												<div class="font-semibold text-text-primary">Pan-40 Strip (10+1)</div>
												<div class="text-[10px] text-text-muted">Pantoprazole 40mg • Alkem</div>
											</td>
											<td class="px-2 py-2 text-center font-mono text-[11px]">
												<span class="text-text-secondary">PT-1033</span>
												<span class="block text-[10px] text-success">11/2027</span>
											</td>
											<td class="px-2 py-2 text-right font-mono font-medium">15</td>
											<td class="px-2.5 py-2 text-right font-mono font-semibold text-text-primary">
												₹1,260.00
											</td>
										</tr>
									</tbody>
								</table>
							</div>

							<!-- Totals Bar -->
							<div class="rounded-lg border border-border bg-surface-secondary p-3">
								<div
									class="flex items-center justify-between border-b border-border pb-1.5 font-mono text-[11px] text-text-muted tabular-nums"
								>
									<span>Lines: 3 • Units: 45 • HSN: 3004</span>
									<span>CGST 6% + SGST 6%: ₹341.78</span>
								</div>
								<div class="mt-2 flex items-center justify-between">
									<div class="flex items-center gap-1.5 font-mono text-[10px] text-text-muted">
										<kbd class="rounded border border-border bg-surface px-1.5 py-0.5">[Ctrl+S]</kbd
										>
										<span>Save &amp; Print</span>
									</div>
									<span class="font-mono text-lg font-extrabold text-accent tabular-nums">
										₹3,190.00
									</span>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- OPERATIONAL BENCHMARKS STRIP -->
		<section class="border-b border-border bg-surface-secondary">
			<div class="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
				<div class="grid grid-cols-2 gap-4 md:grid-cols-4">
					<div class="rounded-xl border border-border bg-surface p-4">
						<div class="font-mono text-2xl font-extrabold text-accent tabular-nums">0</div>
						<div
							class="mt-1 font-mono text-[11px] font-semibold tracking-wider text-text-primary uppercase"
						>
							Expired Lots Billed
						</div>
						<div class="mt-0.5 text-xs text-text-muted">Hard-locked by server FEFO</div>
					</div>
					<div class="rounded-xl border border-border bg-surface p-4">
						<div class="font-mono text-2xl font-extrabold text-text-primary tabular-nums">
							&lt; 2s
						</div>
						<div
							class="mt-1 font-mono text-[11px] font-semibold tracking-wider text-text-primary uppercase"
						>
							Invoice &amp; Print Cycle
						</div>
						<div class="mt-0.5 text-xs text-text-muted">Keyboard-first counter speed</div>
					</div>
					<div class="rounded-xl border border-border bg-surface p-4">
						<div class="font-mono text-2xl font-extrabold text-success tabular-nums">100%</div>
						<div
							class="mt-1 font-mono text-[11px] font-semibold tracking-wider text-text-primary uppercase"
						>
							Offline LAN Uptime
						</div>
						<div class="mt-0.5 text-xs text-text-muted">Zero internet dependency</div>
					</div>
					<div class="rounded-xl border border-border bg-surface p-4">
						<div class="font-mono text-2xl font-extrabold text-text-primary tabular-nums">4–10</div>
						<div
							class="mt-1 font-mono text-[11px] font-semibold tracking-wider text-text-primary uppercase"
						>
							Concurrent Terminals
						</div>
						<div class="mt-0.5 text-xs text-text-muted">Row-locked stock accuracy</div>
					</div>
				</div>
			</div>
		</section>

		<!-- OVERVIEW SECTION (Indian Stockist & Chemist Counter Workflows) -->
		<section id="overview" class="border-b border-border bg-surface py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="grid items-center gap-10 lg:grid-cols-12">
					<div class="lg:col-span-7">
						<span class="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
							Built for Indian Pharmaceutical Trade
						</span>
						<h2 class="mt-2 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
							Marg &amp; PKS-Grade Stockist Depth with Modern Clinical Clarity
						</h2>
						<p class="mt-3 text-sm leading-relaxed text-text-secondary">
							Traditional stockist systems force operators through cluttered legacy menus or break
							during internet drops. MedStock ERP delivers dense, keyboard-driven wholesale and
							retail workflows backed by transactional PostgreSQL integrity.
						</p>

						<div class="mt-6 grid gap-3 sm:grid-cols-2">
							<div
								class="flex items-start gap-2.5 rounded-lg border border-border bg-surface-secondary p-3"
							>
								<Check class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
								<div>
									<div class="text-xs font-semibold text-text-primary">
										Multi-Unit &amp; Free-Scheme Math
									</div>
									<p class="mt-0.5 text-[11px] text-text-muted">
										Box, Strip, and loose Unit conversions with 10+1 / 10+2 trade deal schemes.
									</p>
								</div>
							</div>
							<div
								class="flex items-start gap-2.5 rounded-lg border border-border bg-surface-secondary p-3"
							>
								<Check class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
								<div>
									<div class="text-xs font-semibold text-text-primary">
										Append-Only Stock Event Ledger
									</div>
									<p class="mt-0.5 text-[11px] text-text-muted">
										Every inward GRN, sale, return, and stocktake adjustment is auditable.
									</p>
								</div>
							</div>
							<div
								class="flex items-start gap-2.5 rounded-lg border border-border bg-surface-secondary p-3"
							>
								<Check class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
								<div>
									<div class="text-xs font-semibold text-text-primary">
										Wholesale GSTIN &amp; DL Gating
									</div>
									<p class="mt-0.5 text-[11px] text-text-muted">
										Validates state codes, Drug License numbers, and inter-state IGST vs CGST/SGST.
									</p>
								</div>
							</div>
							<div
								class="flex items-start gap-2.5 rounded-lg border border-border bg-surface-secondary p-3"
							>
								<Check class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
								<div>
									<div class="text-xs font-semibold text-text-primary">QR LAN Terminal Pairing</div>
									<p class="mt-0.5 text-[11px] text-text-muted">
										Connect secondary cashier PCs and stocktake tablets over local Wi-Fi/LAN.
									</p>
								</div>
							</div>
						</div>
					</div>

					<div class="flex justify-center lg:col-span-5">
						<div
							class="overflow-hidden rounded-xl border border-border bg-surface-secondary p-2 shadow-xs"
						>
							<img
								src="/images/about-doctor.jpg"
								alt="Pharmacist verifying medicine batch expiry and stock inventory"
								width="640"
								height="478"
								loading="lazy"
								decoding="async"
								class="h-72 w-full max-w-md rounded-lg object-cover"
							/>
							<div
								class="mt-2 flex items-center justify-between px-1 py-1 text-[11px] text-text-muted"
							>
								<span class="font-mono font-semibold text-text-secondary">
									BATCH FEFO &amp; SHELF-LIFE AUDIT
								</span>
								<span class="font-mono text-accent">&lt;90d Amber Alert</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</section>

		<!-- CORE ERP MODULES GRID -->
		<section id="modules" class="border-b border-border bg-surface-secondary py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="max-w-2xl">
					<span class="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
						Core ERP Capabilities
					</span>
					<h2 class="mt-1.5 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
						Integrated Modules for Complete Stockist Control
					</h2>
					<p class="mt-2 text-sm text-text-secondary">
						Every counter bill automatically updates batch stock, party Khata receivables, statutory
						drug registers, and GSTR-1 tax slabs in a single database transaction.
					</p>
				</div>

				<div class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{#each modules as mod (mod.title)}
						<div
							class="flex flex-col justify-between rounded-xl border p-5 transition-colors {mod.highlight
								? 'border-accent bg-surface shadow-xs'
								: 'border-border bg-surface hover:border-border-strong'}"
						>
							<div>
								<div class="flex items-center justify-between gap-2">
									<div
										class="flex h-10 w-10 items-center justify-center rounded-lg {mod.statutory
											? 'bg-schedule-h1-light text-schedule-h1'
											: mod.highlight
												? 'bg-accent-solid text-white'
												: 'bg-accent-light text-accent'}"
									>
										<mod.icon size={20} />
									</div>
									<span
										class="rounded border px-2 py-0.5 font-mono text-[10px] font-semibold {mod.statutory
											? 'border-schedule-h1/30 bg-schedule-h1-light text-schedule-h1'
											: 'border-border bg-surface-secondary text-text-muted'}"
									>
										{mod.tag}
									</span>
								</div>

								<h3 class="mt-4 text-base font-bold text-text-primary">{mod.title}</h3>
								<p class="mt-1.5 text-xs leading-relaxed text-text-secondary">{mod.desc}</p>
							</div>

							<div class="mt-5 border-t border-border-subtle pt-3">
								<a
									href={mod.href}
									class="inline-flex items-center gap-1.5 text-xs font-semibold text-accent transition-colors hover:text-accent-hover"
								>
									<span>Open Module</span>
									<ArrowRight size={13} />
								</a>
							</div>
						</div>
					{/each}
				</div>
			</div>
		</section>

		<!-- THREE-STEP STOCKIST WORKFLOW -->
		<section id="workflow" class="border-b border-border bg-surface py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="text-center">
					<span class="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
						Operational Flow
					</span>
					<h2 class="mt-1.5 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
						From Distributor Inward GRN to Statutory GST Invoice
					</h2>
				</div>

				<div class="mt-10 grid gap-6 md:grid-cols-3">
					<div class="rounded-xl border border-border bg-surface-secondary p-5">
						<div class="flex items-center justify-between">
							<div
								class="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-accent"
							>
								<Package size={20} />
							</div>
							<span class="font-mono text-xs font-bold text-text-muted">STEP 01</span>
						</div>
						<h3 class="mt-4 text-sm font-bold text-text-primary">Inward GRN &amp; Batch Tagging</h3>
						<p class="mt-1.5 text-xs leading-relaxed text-text-secondary">
							Enter supplier invoice reference, batch code, expiry date, purchase rate, MRP, and
							deal scheme. Payables and batch lots update atomically.
						</p>
					</div>

					<div class="rounded-xl border border-border bg-surface-secondary p-5">
						<div class="flex items-center justify-between">
							<div
								class="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-accent"
							>
								<ShoppingCart size={20} />
							</div>
							<span class="font-mono text-xs font-bold text-text-muted">STEP 02</span>
						</div>
						<h3 class="mt-4 text-sm font-bold text-text-primary">FEFO Allocation &amp; H1 Check</h3>
						<p class="mt-1.5 text-xs leading-relaxed text-text-secondary">
							Scan barcode or search formulation. Earliest-expiring valid batch is allocated
							automatically, and Schedule H1 drugs prompt mandatory doctor Rx capture.
						</p>
					</div>

					<div class="rounded-xl border border-border bg-surface-secondary p-5">
						<div class="flex items-center justify-between">
							<div
								class="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-surface text-accent"
							>
								<Receipt size={20} />
							</div>
							<span class="font-mono text-xs font-bold text-text-muted">STEP 03</span>
						</div>
						<h3 class="mt-4 text-sm font-bold text-text-primary">
							Khata Settlement &amp; GST Print
						</h3>
						<p class="mt-1.5 text-xs leading-relaxed text-text-secondary">
							Settle via Cash, UPI, or wholesale Khata credit. Print HSN-summarized GST tax invoice
							and log an immutable entry to the sync outbox.
						</p>
					</div>
				</div>
			</div>
		</section>

		<!-- ARCHITECTURE & LOW-SPEC HARDWARE SECTION -->
		<section id="architecture" class="border-b border-border bg-surface-secondary py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="max-w-2xl">
					<span class="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
						System Engineering
					</span>
					<h2 class="mt-1.5 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
						Engineered for Real Counter Hardware &amp; Unstable Internet
					</h2>
					<p class="mt-2 text-sm text-text-secondary">
						Designed to run smoothly on existing 4 GB RAM desktop PCs over local LAN while syncing
						cleanly to cloud PostgreSQL when connectivity is available.
					</p>
				</div>

				<div class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
					{#each architectureSpecs as spec (spec.title)}
						<div class="rounded-xl border border-border bg-surface p-5">
							<div class="flex items-center justify-between">
								<div
									class="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-light text-accent"
								>
									<spec.icon size={18} />
								</div>
								<span class="font-mono text-[10px] font-semibold text-text-muted">
									{spec.tag}
								</span>
							</div>
							<h3 class="mt-3.5 text-sm font-bold text-text-primary">{spec.title}</h3>
							<p class="mt-1.5 text-xs leading-relaxed text-text-secondary">{spec.desc}</p>
						</div>
					{/each}
				</div>
			</div>
		</section>

		<!-- ROLE-BASED ACCESS & WORKFLOWS -->
		<section id="roles" class="border-b border-border bg-surface py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="max-w-2xl">
					<span class="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
						Role-Based Access Control
					</span>
					<h2 class="mt-1.5 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
						Purpose-Built Views for Every Pharmacy Stakeholder
					</h2>
				</div>

				<div class="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
					{#each rolesList as item (item.name)}
						<div
							class="flex flex-col overflow-hidden rounded-xl border border-border bg-surface-secondary"
						>
							<img
								src={item.image}
								alt={item.name}
								width="480"
								height="360"
								loading="lazy"
								decoding="async"
								class="h-40 w-full object-cover"
							/>
							<div class="flex flex-1 flex-col justify-between p-4">
								<div>
									<div class="flex items-center justify-between gap-2">
										<span
											class="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-accent"
										>
											{item.badge}
										</span>
										<span class="font-mono text-[10px] font-semibold text-text-muted">
											{item.metric}
										</span>
									</div>
									<h3 class="mt-2.5 text-sm font-bold text-text-primary">{item.name}</h3>
									<div class="text-[11px] font-medium text-text-muted">{item.role}</div>
									<p class="mt-2 text-xs leading-relaxed text-text-secondary">{item.desc}</p>
								</div>
							</div>
						</div>
					{/each}
				</div>
			</div>
		</section>

		<!-- STORE SETUP & HARDWARE DEPLOYMENT AUDIT FORM -->
		<section id="audit" class="bg-surface-secondary py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="grid items-start gap-10 lg:grid-cols-12">
					<div class="lg:col-span-5">
						<span class="font-mono text-[11px] font-semibold tracking-wider text-accent uppercase">
							On-Premise &amp; Cloud Onboarding
						</span>
						<h2 class="mt-1.5 text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
							Request a Store Server &amp; Counter Hardware Assessment
						</h2>
						<p class="mt-3 text-sm leading-relaxed text-text-secondary">
							Deploying across multiple billing counters or migrating existing product masters and
							opening Khata balances? Log your store hardware profile locally on this server or
							start immediately with self-serve store registration.
						</p>

						<div class="mt-6 space-y-2.5 text-xs text-text-secondary">
							<div class="flex items-center gap-2">
								<CheckCircle2 class="h-4 w-4 shrink-0 text-success" />
								<span
									>Existing desktop PC, barcode scanner &amp; thermal printer compatibility check</span
								>
							</div>
							<div class="flex items-center gap-2">
								<CheckCircle2 class="h-4 w-4 shrink-0 text-success" />
								<span>HSN product catalogue &amp; party opening balance migration checklist</span>
							</div>
							<div class="flex items-center gap-2">
								<CheckCircle2 class="h-4 w-4 shrink-0 text-success" />
								<span>Multi-counter LAN pairing &amp; automated daily SQL backup setup</span>
							</div>
						</div>

						<div class="mt-6">
							<a href="/register">
								<Button variant="outline" size="md">
									<span>Or Register a Store Instantly</span>
									<ArrowRight class="h-4 w-4" />
								</Button>
							</a>
						</div>
					</div>

					<div class="lg:col-span-7">
						<div class="rounded-xl border border-border bg-surface p-6 shadow-xs">
							{#if auditSubmitted}
								<div class="py-6 text-center">
									<div
										class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-light text-success"
									>
										<CheckCircle2 size={24} />
									</div>
									<h3 class="mt-3 text-base font-bold text-text-primary">
										Store Deployment Assessment Saved
									</h3>
									{#if auditReferenceId}
										<div class="mt-1.5">
											<span
												class="inline-block rounded border border-border bg-surface-secondary px-2 py-0.5 font-mono text-[11px] font-semibold text-accent"
											>
												Ref: {auditReferenceId}
											</span>
										</div>
									{/if}
									<p class="mx-auto mt-2 max-w-md text-xs text-text-secondary">
										Thank you, <span class="font-semibold text-text-primary">{contactName}</span>.
										The hardware assessment for
										<span class="font-semibold text-text-primary">{storeName}</span>
										({terminalCount}) has been logged with contact number
										<span class="font-mono">{contactPhone}</span>.
									</p>
									<div class="mt-5 flex justify-center gap-3">
										<Button variant="secondary" size="sm" onclick={resetAuditForm}>
											Submit Another Store
										</Button>
										<a href="/register">
											<Button variant="primary" size="sm">Create Store Account Now</Button>
										</a>
									</div>
								</div>
							{:else}
								<form onsubmit={handleStoreAuditRequest} class="space-y-4">
									<div class="grid gap-4 sm:grid-cols-2">
										<div>
											<label
												for="audit-store-name"
												class="mb-1 block text-xs font-semibold text-text-secondary"
											>
												Medical Store / Agency Name *
											</label>
											<input
												id="audit-store-name"
												type="text"
												required
												maxlength="120"
												bind:value={storeName}
												placeholder="e.g. Gupta Pharma Distributors"
												class="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
											/>
										</div>
										<div>
											<label
												for="audit-contact-name"
												class="mb-1 block text-xs font-semibold text-text-secondary"
											>
												Proprietor / Contact Person *
											</label>
											<input
												id="audit-contact-name"
												type="text"
												required
												maxlength="100"
												bind:value={contactName}
												placeholder="e.g. Rajesh Gupta"
												class="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
											/>
										</div>
									</div>

									<div class="grid gap-4 sm:grid-cols-2">
										<div>
											<label
												for="audit-phone"
												class="mb-1 block text-xs font-semibold text-text-secondary"
											>
												Mobile / WhatsApp Number *
											</label>
											<input
												id="audit-phone"
												type="tel"
												required
												inputmode="tel"
												pattern=".*[0-9].*"
												maxlength="20"
												bind:value={contactPhone}
												placeholder="+91 98765 43210"
												class="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
											/>
										</div>
										<div>
											<label
												for="audit-dl"
												class="mb-1 block text-xs font-semibold text-text-secondary"
											>
												Drug License No. (Form 20B / 21B)
											</label>
											<input
												id="audit-dl"
												type="text"
												maxlength="60"
												bind:value={drugLicenseNo}
												placeholder="Optional — e.g. UP-BAL-20B-10482"
												class="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
											/>
										</div>
									</div>

									<div class="grid gap-4 sm:grid-cols-2">
										<div>
											<label
												for="audit-store-type"
												class="mb-1 block text-xs font-semibold text-text-secondary"
											>
												Operation Mode
											</label>
											<select
												id="audit-store-type"
												bind:value={storeType}
												class="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-primary focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
											>
												<option>Wholesale + Retail (Dual Counter)</option>
												<option>Wholesale Stockist / Distributor (B2B)</option>
												<option>High-Volume Retail Chemist (B2C)</option>
											</select>
										</div>
										<div>
											<label
												for="audit-terminals"
												class="mb-1 block text-xs font-semibold text-text-secondary"
											>
												Counter Terminals
											</label>
											<select
												id="audit-terminals"
												bind:value={terminalCount}
												class="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-primary focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
											>
												<option>1 Standalone Counter PC</option>
												<option>2–4 Billing Terminals (LAN Server)</option>
												<option>5–10 Terminals + Warehouse GRN Desk</option>
											</select>
										</div>
									</div>

									<div>
										<label
											for="audit-hardware"
											class="mb-1 block text-xs font-semibold text-text-secondary"
										>
											Existing Printer / Migration Notes
										</label>
										<input
											id="audit-hardware"
											type="text"
											maxlength="300"
											bind:value={existingHardware}
											placeholder="e.g. 80mm USB thermal printer, migrating CSV item master from legacy software"
											class="w-full rounded-md border border-border bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none"
										/>
									</div>

									<Button
										type="submit"
										variant="primary"
										size="lg"
										loading={isSubmitting}
										class="w-full"
									>
										<Send size={14} />
										<span>Submit Store Hardware Assessment</span>
									</Button>
								</form>
							{/if}
						</div>
					</div>
				</div>
			</div>
		</section>
	</main>

	<!-- FOOTER -->
	<footer class="border-t border-border bg-sidebar text-sidebar-text">
		<div class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
			<div class="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
				<div>
					<div class="flex items-center gap-2.5">
						<div
							class="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-solid text-white"
						>
							<Cross class="h-4 w-4" />
						</div>
						<span class="text-base font-bold text-sidebar-text-active">MedStock ERP</span>
					</div>
					<p class="mt-3 text-xs leading-relaxed text-sidebar-text">
						Wholesale and retail pharmaceutical ERP built for FEFO batch accuracy, counter speed,
						dual-party Khata ledgers, and Indian statutory GST &amp; Drugs Act compliance.
					</p>
					<div class="mt-3 inline-flex items-center gap-1.5 font-mono text-[11px] text-primary-400">
						<Clock size={13} />
						<span>100% Offline-First LAN Uptime</span>
					</div>
				</div>

				<div>
					<h4
						class="font-mono text-[11px] font-semibold tracking-wider text-sidebar-text-active uppercase"
					>
						ERP Workspace
					</h4>
					<ul class="mt-3 space-y-2 text-xs">
						<li>
							<a href="/sales/new" class="transition-colors hover:text-sidebar-text-active"
								>Counter POS Billing</a
							>
						</li>
						<li>
							<a href="/inventory/batches" class="transition-colors hover:text-sidebar-text-active"
								>FEFO Batch Inventory</a
							>
						</li>
						<li>
							<a href="/customers" class="transition-colors hover:text-sidebar-text-active"
								>Customer Khata Ledgers</a
							>
						</li>
						<li>
							<a href="/purchases/new" class="transition-colors hover:text-sidebar-text-active"
								>Inward GRN Entry</a
							>
						</li>
						<li>
							<a href="/suppliers" class="transition-colors hover:text-sidebar-text-active"
								>Supplier Payables</a
							>
						</li>
					</ul>
				</div>

				<div>
					<h4
						class="font-mono text-[11px] font-semibold tracking-wider text-sidebar-text-active uppercase"
					>
						Statutory &amp; Filings
					</h4>
					<ul class="mt-3 space-y-2 text-xs">
						<li>
							<a
								href="/reports/schedule-h1"
								class="transition-colors hover:text-sidebar-text-active"
								>Schedule H1 &amp; Form 35 Log</a
							>
						</li>
						<li>
							<a href="/reports/gst" class="transition-colors hover:text-sidebar-text-active"
								>GSTR-1 Tax Filing Statement</a
							>
						</li>
						<li>
							<a href="/reports/expiry" class="transition-colors hover:text-sidebar-text-active"
								>Near-Expiry (&lt;90d) Report</a
							>
						</li>
						<li>
							<a href="/reports/audit" class="transition-colors hover:text-sidebar-text-active"
								>Immutable Audit Trail</a
							>
						</li>
						<li>
							<a href="/settings/network" class="transition-colors hover:text-sidebar-text-active"
								>LAN Terminal QR Pairing</a
							>
						</li>
					</ul>
				</div>

				<div>
					<h4
						class="font-mono text-[11px] font-semibold tracking-wider text-sidebar-text-active uppercase"
					>
						Deployment &amp; Support
					</h4>
					<ul class="mt-3 space-y-2 text-xs">
						<li class="flex items-center gap-2">
							<Phone size={14} class="text-primary-400" />
							<span class="font-mono text-sidebar-text-active">+91 98765 43210</span>
						</li>
						<li class="flex items-center gap-2">
							<Mail size={14} class="text-primary-400" />
							<span>support@mederp-pharmacy.in</span>
						</li>
						<li class="flex items-center gap-2">
							<MapPin size={14} class="text-primary-400" />
							<span>Ballia, Uttar Pradesh — India</span>
						</li>
					</ul>
				</div>
			</div>

			<div
				class="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs sm:flex-row"
			>
				<div>
					© {new Date().getFullYear()} MedStock ERP. Indian Drugs &amp; Cosmetics Act (Rule 65) &amp;
					GST Compliant.
				</div>
				<div class="flex items-center gap-5">
					<a href="/register" class="transition-colors hover:text-sidebar-text-active"
						>Register Store</a
					>
					<a href="/login" class="transition-colors hover:text-sidebar-text-active">Staff Login</a>
					<a href="/dashboard" class="transition-colors hover:text-sidebar-text-active">Dashboard</a
					>
					<a href="/settings" class="transition-colors hover:text-sidebar-text-active">Settings</a>
				</div>
			</div>
		</div>
	</footer>
</div>
