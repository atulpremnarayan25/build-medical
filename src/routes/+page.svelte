<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '$lib/components/common';
	import ThemeToggle from '$lib/components/common/ThemeToggle.svelte';
	import {
		Plus,
		ShieldCheck,
		CheckCircle2,
		Activity,
		Cross,
		Box,
		LayoutDashboard,
		Zap,
		Barcode,
		CheckCircle2,
		ArrowRight
	} from '@lucide/svelte';
	import { addToast } from '$lib/stores/toastStore.svelte.js';

	let user = $derived(page.data?.user);
	let mobileMenuOpen = $state(false);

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

	function handleStoreAuditRequest(e: Event) {
		e.preventDefault();
		if (!storeName.trim() || !contactPhone.trim() || !contactName.trim()) {
			addToast('warning', 'Please provide store name, contact person, and phone number.');
			return;
		}

		isSubmitting = true;
		setTimeout(() => {
			isSubmitting = false;
			auditSubmitted = true;
			addToast('success', `Store audit requested for "${storeName}". Our engineering team will contact you at ${contactPhone}!`);
		}, 600);
	}

	const rolesList = [
		{
			name: 'Store Owner / Administrator',
			role: 'Proprietor & Financial Controller',
			image: '/images/hero-doctor.jpg',
			badge: 'Admin / Superuser',
			access: 'Full Access',
			metric: 'Live Margins & Khata',
			desc: 'Complete oversight of inventory valuation, gross margins, customer credit limits, supplier payables, and GST tax filings.'
		},
		{
			name: 'Counter Biller / Cashier',
			role: 'Front-Desk Retail & B2B Billing',
			image: '/images/doctor-2.jpg',
			badge: 'High-Speed POS',
			access: '< 2s Billing',
			metric: '500+ Bills / Day',
			desc: 'Keyboard-first POS terminal, rapid barcode scanning, hold/park bills (F6), and split tender payments (Cash/UPI/Khata).'
		},
		{
			name: 'Store & Warehouse Manager',
			role: 'Procurement & Batch Auditor',
			image: '/images/doctor-1.jpg',
			badge: 'Inventory Controller',
			access: 'FEFO Enforced',
			metric: 'Zero Stock Loss',
			desc: 'Handles supplier inward GRN, records batch numbers and expiry dates, manages strip-to-box conversions, and damage write-offs.'
		},
		{
			name: 'B2B Wholesale Retailer Client',
			role: 'Independent Chemist & Stockist',
			image: '/images/doctor-3.jpg',
			badge: 'Wholesale Khata',
			access: 'GST & DL Verified',
			metric: '30-Day Credit Terms',
			desc: 'Wholesale customer with registered Drug License, receiving itemized GST invoices, monthly khata statements, and credit terms.'
		}
	];

	const modules = [
		{
			title: 'High-Speed POS & Billing',
			desc: 'Sub-2-second bill creation with F2 search, barcode scanning, F6 park/hold bills, and split retail payment (Cash/UPI).',
			icon: ShoppingCart,
			tag: 'FR-SAL-001',
			href: '/sales/new',
			active: false
		},
		{
			title: 'FEFO Batch & Expiry Control',
			desc: 'First-Expiry-First-Out auto-selection across batches. Expired lots are hard-locked from dispensing to ensure zero compliance risks.',
			icon: Warehouse,
			tag: 'FR-INV-004',
			href: '/inventory',
			active: true // Highlighted in reference
		},
		{
			title: 'Wholesale Khata & Credit Ledger',
			desc: 'Running chronological debtor ledger for retailer clients, configurable credit limits, aging analysis, and partial payments.',
			icon: Users,
			tag: 'FR-CUS-002',
			href: '/customers',
			active: false
		},
		{
			title: 'Procurement & Inward GRN',
			desc: 'Direct supplier purchase entry recording batch code, expiry, MRP, purchase cost, and automatic credit to supplier payables.',
			icon: Package,
			tag: 'FR-PUR-001',
			href: '/purchases',
			active: false
		},
		{
			title: 'Schedule H1 & Drug Registers',
			desc: 'Statutory Form 35 Schedule H, H1 and X narcotic logs with patient address, prescriber MCI number, and inspectorate exports.',
			icon: ShieldCheck,
			tag: 'FR-RPT-002',
			href: '/reports',
			active: false
		},
		{
			title: 'GST Invoicing & Audit Trails',
			desc: 'Itemized CGST/SGST/IGST breakdown, HSN-coded thermal invoices, sequential non-colliding numbering, and immutable audit logs.',
			icon: FileText,
			tag: 'FR-RPT-001',
			href: '/reports',
			active: false
		}
	];

	const facilities = [
		{
			title: 'LAN Store Server (Offline-First)',
			desc: 'Authoritative local PostgreSQL engine ensures 4–10 counter terminals bill at zero latency with 100% uptime during broadband outages.',
			tag: 'OFFLINE FIRST'
		},
		{
			title: 'Low-Spec Hardware Optimization',
			desc: 'Tuned for legacy dual-core desktop PCs with 4GB RAM (<300MB RAM footprint), eliminating expensive computer hardware upgrades.',
			tag: 'PERFORMANCE'
		},
		{
			title: 'ESC/POS Thermal & Barcode Setup',
			desc: 'Direct USB/LAN ESC/POS thermal receipt printing (80mm/58mm), electronic cash drawer kicks, and instant barcode scanner wedges.',
			tag: 'HARDWARE READY'
		},
		{
			title: 'Reliable Cloud Outbox Sync',
			desc: 'Deterministic outbox changelog pattern safely backs up transactional data to cloud storage as soon as internet connectivity resumes.',
			tag: 'SECURITY & CLOUD'
		}
	];
</script>

<svelte:head>
	<title>MedERP — Wholesale & Retail Medical Store System</title>
	<meta
		name="description"
		content="MedERP is a purpose-built medical store and wholesale pharmacy ERP with First-Expiry-First-Out (FEFO) batch tracking, customer khata credit ledgers, and GST-compliant invoicing."
	/>
</svelte:head>

<div class="flex min-h-screen flex-col bg-surface-secondary text-text-primary">
	<!-- Navigation -->
	<header class="sticky top-0 z-50 border-b border-border/80 bg-surface/90 backdrop-blur-md">
		<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
			<div class="flex h-16 items-center justify-between">
				<div class="flex items-center gap-2.5">
					<div
						class="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white shadow-xs"
					>
						<Cross class="h-5 w-5" />
					</div>
					<div class="flex flex-col">
						<span class="text-base font-bold tracking-tight text-text-primary">MedStock ERP</span>
						<span class="font-mono text-[10px] font-medium tracking-wider text-accent uppercase"
							>Pharma Distribution</span
						>
					</div>
				</div>

				<div class="flex items-center gap-3">
					<ThemeToggle compact={true} />
					{#if user}
						<span class="hidden text-xs font-medium text-text-muted sm:inline-block">
							{user.name}
						</span>
						<a href="/dashboard">
							<Button variant="primary" size="sm">Go to Dashboard</Button>
						</a>
					{:else}
						<a
							href="/login"
							class="text-xs font-semibold text-text-secondary transition-colors hover:text-accent"
						>
							Log in
						</a>
						<a href="/register">
							<Button variant="primary" size="sm">Get Started</Button>
						</a>
					{/if}
				</button>
			</div>
		</div>

		<!-- Mobile Navigation Sheet -->
		{#if mobileMenuOpen}
			<!-- Backdrop -->
			<div
				class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs md:hidden"
				onclick={() => (mobileMenuOpen = false)}
				onkeydown={(e) => e.key === 'Escape' && (mobileMenuOpen = false)}
				role="button"
				tabindex="-1"
				aria-label="Close navigation overlay"
			></div>

			<!-- Sliding Drawer -->
			<div
				class="fixed top-0 right-0 bottom-0 z-50 flex w-72 max-w-[85vw] flex-col border-l border-slate-200 bg-white p-5 shadow-2xl md:hidden"
			>
				<div class="flex items-center justify-between border-b border-slate-100 pb-4 mb-4">
					<div class="flex items-center gap-2">
						<div class="flex h-8 w-8 items-center justify-center rounded-full bg-teal-600 text-white">
							<Plus size={18} strokeWidth={3} />
						</div>
						<span class="text-lg font-extrabold text-teal-800">MedERP</span>
					</div>
					<button
						class="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
						onclick={() => (mobileMenuOpen = false)}
						aria-label="Close menu"
					>
						<X size={18} />
					</button>
				</div>

				<nav class="flex flex-col gap-1.5 overflow-y-auto">
					<a href="/" onclick={() => (mobileMenuOpen = false)} class="rounded-xl px-4 py-3 min-h-[44px] flex items-center text-sm font-semibold text-teal-700 bg-teal-50">Home</a>
					<a href="#about" onclick={() => (mobileMenuOpen = false)} class="rounded-xl px-4 py-3 min-h-[44px] flex items-center text-sm font-medium text-slate-700 hover:bg-slate-50">Overview</a>
					<a href="#modules" onclick={() => (mobileMenuOpen = false)} class="rounded-xl px-4 py-3 min-h-[44px] flex items-center text-sm font-medium text-slate-700 hover:bg-slate-50">ERP Modules</a>
					<a href="#workflow" onclick={() => (mobileMenuOpen = false)} class="rounded-xl px-4 py-3 min-h-[44px] flex items-center text-sm font-medium text-slate-700 hover:bg-slate-50">Workflow</a>
					<a href="#architecture" onclick={() => (mobileMenuOpen = false)} class="rounded-xl px-4 py-3 min-h-[44px] flex items-center text-sm font-medium text-slate-700 hover:bg-slate-50">Architecture</a>
					<a href="#audit" onclick={() => (mobileMenuOpen = false)} class="rounded-xl px-4 py-3 min-h-[44px] flex items-center text-sm font-medium text-slate-700 hover:bg-slate-50">Store Audit</a>
				</nav>

				<div class="mt-auto border-t border-slate-100 pt-4 flex flex-col gap-2.5">
					<a
						href="/dashboard"
						class="flex items-center justify-center rounded-xl bg-teal-600 py-3 text-xs font-bold text-white shadow-xs min-h-[44px]"
					>
						Enter MedERP Portal
					</a>
					<a
						href="/sales/new"
						onclick={() => (mobileMenuOpen = false)}
						class="flex items-center justify-center rounded-xl bg-[#1d4ed8] py-3 text-xs font-bold text-white shadow-xs min-h-[44px]"
					>
						Launch Billing POS
					</a>
				</div>
			</div>
		{/if}
	</header>

	<!-- Hero Section -->
	<main class="flex-grow">
		<div class="relative overflow-hidden border-b border-border/70 bg-surface">
			<div class="mx-auto max-w-7xl">
				<div
					class="grid grid-cols-1 items-center gap-12 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:px-8 lg:py-20"
				>
					<!-- Hero Text -->
					<div class="text-center lg:col-span-6 lg:text-left">
						<div
							class="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent-light/50 px-3.5 py-1 text-xs font-semibold text-accent shadow-2xs"
						>
							<ShieldCheck class="h-3.5 w-3.5" />
							<span>Offline-First LAN Appliance • Form 35 Compliant</span>
						</div>

						<h1
							class="text-3xl leading-tight font-black tracking-tight text-text-primary sm:text-4xl md:text-5xl lg:text-5xl"
						>
							Wholesale Pharma
							<span class="block text-accent">Management System</span>
						</h1>

						<p class="mt-4 max-w-xl text-sm leading-relaxed text-text-secondary sm:mx-auto lg:mx-0">
							High-speed counter billing, FEFO batch expiry intelligence, dual-party Khata ledger,
							and statutory GST filings in one offline-resilient workspace.
						</p>

						<div class="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
							{#if user}
								<a href="/dashboard">
									<Button variant="primary" size="lg" class="w-full sm:w-auto">
										<span>Open Dashboard</span>
										<ArrowRight class="ml-1 h-4 w-4" />
									</Button>
								</a>
								{#if mod.active}
									<span class="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700 uppercase">
										FEFO Core
									</span>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</div>
		</section>

		<!-- WORK PROCESS (Three-Step Dispensing & Invoicing Workflow) -->
		<section id="workflow" class="py-20 bg-white">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 text-center">
				<div class="inline-flex items-center gap-2 text-xs font-bold tracking-widest text-teal-600 uppercase">
					<span class="h-0.5 w-6 bg-teal-500"></span>
					<span>End-to-End Workflow</span>
					<span class="h-0.5 w-6 bg-teal-500"></span>
				</div>
				<h2 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
					From Inward GRN to Statutory Tax Invoice
				</h2>
				<p class="mt-3 text-xs sm:text-sm text-slate-500 max-w-xl mx-auto">
					Streamlined operations designed for speed at the counter and strict compliance in the books.
				</p>

				<div class="mt-12 grid gap-8 sm:grid-cols-3">
					<!-- Step 1 -->
					<div class="flex flex-col items-center">
						<div
							class="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 border border-teal-200 mb-4"
						>
							<Package size={28} />
						</div>
						<div class="text-[11px] font-bold text-teal-600 uppercase tracking-wider mb-1">Step 1</div>
						<h3 class="text-base font-bold text-slate-900">Inward GRN & Batch Tagging</h3>
						<p class="mt-2 text-xs text-slate-500 max-w-xs leading-relaxed">
							Record supplier invoice with batch code, expiry date, purchase rate, MRP, and packaging conversion ratios.
						</p>
					</div>

					<!-- Step 2 -->
					<div class="flex flex-col items-center">
						<div
							class="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 border border-teal-200 mb-4"
						>
							<ShoppingCart size={28} />
						</div>
						<div class="text-[11px] font-bold text-teal-600 uppercase tracking-wider mb-1">Step 2</div>
						<h3 class="text-base font-bold text-slate-900">Fast FEFO POS Dispensing</h3>
						<p class="mt-2 text-xs text-slate-500 max-w-xs leading-relaxed">
							Scan barcode or search medicine name. MedERP auto-allocates stock from the nearest-expiry lot without manual lookup.
						</p>
					</div>

					<!-- Step 3 -->
					<div class="flex flex-col items-center">
						<div
							class="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 border border-teal-200 mb-4"
						>
							<Receipt size={28} />
						</div>
						<div class="text-[11px] font-bold text-teal-600 uppercase tracking-wider mb-1">Step 3</div>
						<h3 class="text-base font-bold text-slate-900">Settlement, Khata & GST Print</h3>
						<p class="mt-2 text-xs text-slate-500 max-w-xs leading-relaxed">
							Collect cash/UPI for retail or post to customer khata ledger; print statutory GST tax invoice with HSN breakdown in &lt;2s.
						</p>
					</div>
				</div>
			</div>
		</section>

		<!-- SYSTEM ARCHITECTURE / HARDWARE COMPATIBILITY -->
		<section id="architecture" class="py-20 bg-slate-50/70 border-t border-slate-100">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="grid items-center gap-12 lg:grid-cols-12">
					<div class="lg:col-span-5">
						<div class="flex items-center gap-2 text-xs font-bold tracking-widest text-teal-600 uppercase">
							<span class="h-0.5 w-6 bg-teal-500"></span>
							<span>System Architecture</span>
						</div>
						<h2 class="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
							Engineered for Counter Speed & Zero Downtime
						</h2>
						<p class="mt-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
							MedERP combines local LAN high-velocity transactional databases with background cloud backup.
							Designed to operate effortlessly on legacy dual-core desktop PCs without requiring expensive hardware replacements.
						</p>
						<div class="mt-6">
							<a
								href="#audit"
								class="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-700 transition-all shadow-sm min-h-[44px]"
							>
								<span>Request Hardware Audit</span>
								<ArrowRight size={14} />
							</a>
						</div>
					</div>

					<div class="lg:col-span-7 grid gap-4 sm:grid-cols-2">
						{#each facilities as facility}
							<div
								class="rounded-2xl bg-gradient-to-br from-[#14b8a6] to-[#0d9488] p-6 text-white shadow-lg transition-transform hover:-translate-y-1"
							>
								<span
									class="rounded-md bg-white/20 px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase backdrop-blur-xs"
								>
									{facility.tag}
								</span>
								<h3 class="mt-4 text-base font-bold">{facility.title}</h3>
								<p class="mt-2 text-xs text-teal-50 leading-relaxed">
									{facility.desc}
								</p>
							</div>
						{/each}
					</div>
				</div>
			</div>
		</section>

		<!-- ROLE-BASED ACCESS CONTROL / USER PERSONAS -->
		<section id="roles" class="py-20 sm:py-28 bg-white">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="text-center max-w-xl mx-auto">
					<div class="inline-flex items-center gap-2 text-xs font-bold tracking-widest text-teal-600 uppercase">
						<span class="h-0.5 w-6 bg-teal-500"></span>
						<span>Role-Based Permissions</span>
						<span class="h-0.5 w-6 bg-teal-500"></span>
					</div>
					<h2 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
						Tailored for Every Pharmacy Role
					</h2>
					<p class="mt-2 text-xs text-slate-500">
						Dedicated permission tiers ensuring speed at the counter and complete financial control for the proprietor.
					</p>
				</div>

				<!-- Personas Cards Grid -->
				<div class="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
					{#each rolesList as role}
						<div
							class="group overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-md transition-all hover:shadow-xl hover:-translate-y-1 flex flex-col"
						>
							<div class="aspect-square w-full overflow-hidden bg-teal-50">
								<img
									src={role.image}
									alt={role.name}
									class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
								/>
							</div>

							<div class="p-5 text-center flex-1 flex flex-col justify-between">
								<div>
									<span
										class="inline-block rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-bold text-teal-700 uppercase"
									>
										{role.badge}
									</span>
									<h3 class="mt-2 text-base font-bold text-slate-900">{role.name}</h3>
									<p class="text-xs text-teal-700 font-medium">{role.role}</p>
									<p class="mt-2 text-xs text-slate-500 leading-relaxed text-left line-clamp-3">
										{role.desc}
									</p>
								</div>

								<div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
									<div class="flex items-center gap-1 text-teal-700 font-bold text-[11px]">
										<ShieldCheck size={14} class="text-teal-600" />
										<span>{role.access}</span>
									</div>
									<div class="font-medium text-slate-600 text-[11px]">{role.metric}</div>
								</div>

								<a
									href="#audit"
									class="mt-4 block w-full rounded-xl bg-slate-50 py-2.5 text-xs font-semibold text-teal-700 hover:bg-teal-600 hover:text-white transition-colors min-h-[44px] flex items-center justify-center"
								>
									Configure Role
								</a>
							</div>
						</div>
					{/each}
				</div>
			</div>
		</section>

		<!-- INTERACTIVE STORE ONBOARDING & HARDWARE AUDIT SECTION -->
		<section id="audit" class="py-20 bg-gradient-to-br from-teal-50 via-cyan-50 to-blue-50 border-t border-teal-100">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="grid items-center gap-12 lg:grid-cols-12">
					<!-- Left: Store Trust & Client Story -->
					<div class="lg:col-span-5">
						<div class="flex items-center gap-2 text-xs font-bold tracking-widest text-teal-600 uppercase">
							<span class="h-0.5 w-6 bg-teal-500"></span>
							<span>Verified Store Case Study</span>
						</div>
						<h2 class="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
							Zero Expired Losses & Instant Khata Balance
						</h2>
						<p class="mt-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
							Read how high-volume medical stockists in Ballia, UP eliminated expired inventory write-offs
							and eliminated manual credit reconciliation using MedERP.
						</p>

						<!-- Testimonial Quote Card -->
						<div class="mt-8 rounded-2xl bg-white p-6 shadow-md border border-teal-100">
							<div class="flex items-center gap-1 text-amber-400 mb-3">
								{#each Array(5) as _}
									<Star size={16} class="fill-amber-400" />
								{/each}
							</div>
							<p class="text-xs italic text-slate-600 leading-relaxed">
								"MedERP completely eliminated expired medicine losses at our counter. The unified wholesale khata and retail billing on our existing desktop PCs saved our staff over 3 hours of manual register bookkeeping every single evening."
							</p>
							<div class="mt-4 flex items-center gap-3">
								<div class="flex h-9 w-9 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">
									RS
								</div>
								<div>
									<h4 class="text-xs font-bold text-slate-900">Rajesh K. Sharma</h4>
									<p class="text-[10px] text-slate-500">Managing Partner, Ballia Medical Agencies (UP)</p>
								</div>
							</div>
						</div>
					</div>

					<!-- Right: Store Onboarding & Hardware Audit Form -->
					<div class="lg:col-span-7">
						<div class="rounded-3xl bg-white p-8 sm:p-10 shadow-xl border border-teal-100">
							<h3 class="text-2xl font-bold tracking-tight text-slate-900">Request Store Onboarding & Counter Audit</h3>
							<p class="mt-1 text-xs text-slate-500">
								Verify your pharmacy's existing PC hardware, thermal printers, barcode scanners, and multi-terminal LAN setup.
							</p>

							{#if auditSubmitted}
								<div class="mt-6 rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center">
									<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white mb-3">
										<Check size={24} strokeWidth={3} />
									</div>
									<h4 class="text-base font-bold text-emerald-900">Store Audit Request Logged!</h4>
									<p class="mt-1 text-xs text-emerald-700">
										Thank you, <span class="font-semibold">{contactName}</span>. Your onboarding assessment for
										<span class="font-semibold">{storeName}</span> ({terminalCount}) has been scheduled.
										Our deployment team will reach out at <span class="font-semibold">{contactPhone}</span>.
									</p>
									<button
										type="button"
										onclick={() => (auditSubmitted = false)}
										class="mt-4 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors min-h-[44px]"
									>
										Submit Another Store Request
									</button>
								</div>
							{:else}
								<a href="/register">
									<Button variant="primary" size="lg" class="w-full sm:w-auto">
										<span>Create Stockist Account</span>
										<ArrowRight class="ml-1 h-4 w-4" />
									</Button>
								</a>
								<a href="/login">
									<Button variant="secondary" size="lg" class="w-full sm:w-auto">Sign In</Button>
								</a>
							{/if}
						</div>

						<div
							class="mt-8 flex items-center justify-center gap-6 text-xs text-text-muted lg:justify-start"
						>
							<div class="flex items-center gap-1.5">
								<CheckCircle2 class="h-4 w-4 text-accent" />
								<span>Zero-Internet Ready</span>
							</div>
							<div class="flex items-center gap-1.5">
								<CheckCircle2 class="h-4 w-4 text-accent" />
								<span>Schedule H1 Auditing</span>
							</div>
							<div class="flex items-center gap-1.5">
								<CheckCircle2 class="h-4 w-4 text-accent" />
								<span>Multi-Counter LAN</span>
							</div>
						</div>
					</div>

					<!-- Authentic High-Fidelity POS Terminal Preview Card -->
					<div class="lg:col-span-6">
						<div class="bezel-outer mx-auto max-w-lg shadow-xl">
							<div class="bezel-inner p-4 sm:p-5">
								<!-- Window Titlebar -->
								<div class="mb-3 flex items-center justify-between border-b border-border/60 pb-3">
									<div class="flex items-center gap-2">
										<div class="h-3 w-3 rounded-full bg-danger/80"></div>
										<div class="h-3 w-3 rounded-full bg-warning/80"></div>
										<div class="h-3 w-3 rounded-full bg-success/80"></div>
										<span class="ml-2 font-mono text-xs font-semibold text-text-primary"
											>POS Terminal • Counter 01</span
										>
									</div>
									<div
										class="flex items-center gap-1.5 rounded border border-accent/20 bg-accent-light/50 px-2 py-0.5 font-mono text-[11px] text-accent"
									>
										<span class="h-2 w-2 animate-pulse rounded-full bg-accent"></span>
										<span>STANDALONE</span>
									</div>
								</div>

								<!-- Barcode Scan Bar Mockup -->
								<div
									class="mb-3 flex items-center justify-between rounded-lg border border-accent/30 bg-accent-light/20 px-3 py-2 font-mono text-xs text-accent"
								>
									<div class="flex items-center gap-2">
										<Barcode class="h-4 w-4 shrink-0" />
										<span class="font-semibold">SCAN [F1]: 8901030018821</span>
									</div>
									<span class="rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white"
										>MATCHED</span
									>
								</div>

								<!-- Live Line Items Table Mockup -->
								<div class="mb-3 overflow-hidden rounded-lg border border-border/80 bg-surface">
									<table class="w-full text-left text-xs tabular-nums">
										<thead
											class="border-b border-border/60 bg-surface-secondary/80 text-[10px] font-semibold text-text-muted uppercase"
										>
											<tr>
												<th class="px-2.5 py-1.5">Item & Formulation</th>
												<th class="px-2 py-1.5 text-center">Batch / Exp</th>
												<th class="px-2 py-1.5 text-right">Qty</th>
												<th class="px-2.5 py-1.5 text-right">Amount</th>
											</tr>
										</thead>
										<tbody class="divide-y divide-border/40 text-xs">
											<tr>
												<td class="px-2.5 py-2">
													<div class="font-semibold text-text-primary">Paracetamol 650mg</div>
													<div class="text-[10px] text-text-muted">Dolo-650 (Micro Labs)</div>
												</td>
												<td class="px-2 py-2 text-center font-mono text-[11px]">
													<span class="text-text-secondary">DL-9082</span>
													<span class="block text-[10px] text-text-muted">08/27</span>
												</td>
												<td class="px-2 py-2 text-right font-mono font-medium">20</td>
												<td class="px-2.5 py-2 text-right font-mono font-semibold text-text-primary"
													>₹650.00</td
												>
											</tr>
											<tr class="bg-schedule-h1-light/20">
												<td class="px-2.5 py-2">
													<div class="flex items-center gap-1.5">
														<span class="font-semibold text-text-primary"
															>Amoxicillin + Clav 625</span
														>
														<span
															class="py-0.2 rounded bg-schedule-h1 px-1 text-[9px] font-bold text-white"
															>H1</span
														>
													</div>
													<div class="text-[10px] font-medium text-schedule-h1">
														Dr. R. Sharma (Req)
													</div>
												</td>
												<td class="px-2 py-2 text-center font-mono text-[11px]">
													<span class="text-text-secondary">AX-4411</span>
													<span class="block text-[10px] text-text-muted">11/26</span>
												</td>
												<td class="px-2 py-2 text-right font-mono font-medium">10</td>
												<td class="px-2.5 py-2 text-right font-mono font-semibold text-text-primary"
													>₹1,280.00</td
												>
											</tr>
											<tr>
												<td class="px-2.5 py-2">
													<div class="font-semibold text-text-primary">Pantoprazole 40mg</div>
													<div class="text-[10px] text-text-muted">Pan-40 (Alkem)</div>
												</td>
												<td class="px-2 py-2 text-center font-mono text-[11px]">
													<span class="text-text-secondary">PT-1033</span>
													<span class="block text-[10px] text-text-muted">03/27</span>
												</td>
												<td class="px-2 py-2 text-right font-mono font-medium">15</td>
												<td class="px-2.5 py-2 text-right font-mono font-semibold text-text-primary"
													>₹1,260.00</td
												>
											</tr>
										</tbody>
									</table>
								</div>

								<!-- Financial Calculation Footer Mockup -->
								<div class="rounded-lg border border-border/80 bg-surface-secondary/70 p-3">
									<div
										class="flex items-center justify-between border-b border-border/40 pb-1 font-mono text-xs text-text-muted"
									>
										<span>Items: 3 | Total Units: 45</span>
										<span>GST (12%): ₹382.80</span>
									</div>
									<div class="mt-2 flex items-center justify-between">
										<div>
											<span class="text-[10px] font-bold tracking-wider text-text-muted uppercase"
												>Net Payable</span
											>
											<div class="font-mono text-lg font-black tracking-tight text-accent">
												₹3,572.80
											</div>
										</div>
										<button
											type="button"
											class="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white shadow-xs"
										>
											<Zap class="h-3.5 w-3.5" />
											<span>Tender [F4]</span>
										</button>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<!-- Features Section with Double-Bezel Cards -->
		<div class="bg-surface-secondary py-16">
			<div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div class="text-center">
					<h2 class="text-2xl font-black tracking-tight text-text-primary sm:text-3xl">
						Engineered for Commercial Pharmacy Depots
					</h2>
					<p class="mx-auto mt-2 max-w-2xl text-xs text-text-muted">
						Every workflow is calibrated for high-throughput counters, regulatory audits, and
						offline reliability.
					</p>
				</div>

				<div class="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
					<div class="bezel-outer">
						<div class="bezel-inner p-5">
							<div
								class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-light text-accent"
							>
								<Activity class="h-5 w-5" />
							</div>
							<h3 class="mb-1 text-base font-bold text-text-primary">FEFO Batch & Expiry</h3>
							<p class="text-xs leading-relaxed text-text-secondary">
								First Expiry, First Out routing prevents write-offs and ensures product safety
								compliance before shipment with color-coded risk alerts.
							</p>
						</div>
					</div>

					<div class="bezel-outer">
						<div class="bezel-inner p-5">
							<div
								class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-light text-accent"
							>
								<TrendingUp class="h-5 w-5" />
							</div>
							<h3 class="mb-1 text-base font-bold text-text-primary">Keyboard-First Billing</h3>
							<p class="text-xs leading-relaxed text-text-secondary">
								Rapidly enter 100+ line item invoices with our high-speed thermal-ready POS.
								Complete an entire sale using only F1–F12 hotkeys.
							</p>
						</div>
					</div>

					<div class="bezel-outer">
						<div class="bezel-inner p-5">
							<div
								class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-light text-accent"
							>
								<Users class="h-5 w-5" />
							</div>
							<h3 class="mb-1 text-base font-bold text-text-primary">Dual-Party Khata Ledger</h3>
							<p class="text-xs leading-relaxed text-text-secondary">
								Manage outstanding balances, credit limits, and FIFO voucher settlement for retail
								pharmacies and distributors with instant audit trails.
							</p>
						</div>
					</div>

					<div class="bezel-outer">
						<div class="bezel-inner p-5">
							<div
								class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-light text-accent"
							>
								<Box class="h-5 w-5" />
							</div>
							<h3 class="mb-1 text-base font-bold text-text-primary">Goods Received Notes (GRN)</h3>
							<p class="text-xs leading-relaxed text-text-secondary">
								Streamlined inward shipment entry with dual purchase rate checks, automatic batch
								extraction, and supplier balance credit updates.
							</p>
						</div>
					</div>

					<div class="bezel-outer">
						<div class="bezel-inner p-5">
							<div
								class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-light text-accent"
							>
								<LayoutDashboard class="h-5 w-5" />
							</div>
							<h3 class="mb-1 text-base font-bold text-text-primary">Statutory Tax & Form 35</h3>
							<p class="text-xs leading-relaxed text-text-secondary">
								Generate Drug Inspector-ready Schedule H1 narcotic registers and GSTR-1 B2B/B2C
								summaries with single-click CSV export.
							</p>
						</div>
					</div>

					<div class="bezel-outer">
						<div class="bezel-inner p-5">
							<div
								class="mb-3.5 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-light text-accent"
							>
								<ShieldCheck class="h-5 w-5" />
							</div>
							<h3 class="mb-1 text-base font-bold text-text-primary">Multi-Terminal LAN Pairing</h3>
							<p class="text-xs leading-relaxed text-text-secondary">
								Pair counter cashiers and secondary tablet terminals over local WiFi via QR Code
								without requiring an internet connection.
							</p>
						</div>
					</div>
				</div>
			</div>
		</div>
	</main>

	<!-- Footer -->
	<footer class="border-t border-border bg-surface">
		<div class="mx-auto flex max-w-7xl items-center justify-between px-4 py-6 sm:px-6 lg:px-8">
			<div class="flex items-center gap-2">
				<Cross class="h-4 w-4 text-accent" />
				<span class="text-xs font-medium text-text-muted">
					MedStock ERP &copy; 2026. All rights reserved.
				</span>
			</div>
			<div class="flex gap-4">
				<span class="text-xs text-text-muted">
					Strictly for medical distribution and compliance workflows.
				</span>
			</div>
		</div>
	</footer>
</div>
