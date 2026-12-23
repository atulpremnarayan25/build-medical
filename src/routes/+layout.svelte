<script lang="ts">
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { onMount } from 'svelte';
	import { rum } from '$lib/utils/rum.js';

	import { Sidebar, Topbar, BottomNav } from '$lib/components/layout';
	import { ToastContainer } from '$lib/components/common';
	import { isSidebarCollapsed } from '$lib/stores/appStore.svelte.js';
	import { page } from '$app/state';

	let { children } = $props();

	let currentPath = $derived(page.url.pathname);

	// Public routes (marketing, auth, storefront) render without the internal ERP shell
	let isMarketing = $derived(
		currentPath === '/' ||
			currentPath.startsWith('/login') ||
			currentPath.startsWith('/register') ||
			currentPath.startsWith('/shop/')
	);

	onMount(() => {
		rum.init((metrics) => {
			if (import.meta.env.DEV) {
				console.debug('[RUM Web Vitals]', metrics);
			}
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>MedERP — Wholesale & Retail Medical Store System</title>
</svelte:head>

{#if isMarketing}
	<div class="min-h-screen bg-surface-secondary font-sans text-text-primary">
		{@render children()}
	</div>
	<ToastContainer />
{:else}
	<div class="min-h-screen w-full flex flex-col bg-[#f8fafc] font-sans text-slate-900 selection:bg-teal-100 selection:text-teal-900">
		<!-- Top Navigation Bar -->
		<Navbar />

		<div
			class="flex min-w-0 flex-1 flex-col transition-all duration-200 ease-in-out {isSidebarCollapsed()
				? 'lg:pl-16'
				: 'lg:pl-60'}"
		>
			<!-- Topbar -->
			<Topbar />

			<!-- Main Content -->
			<main class="relative flex-1 overflow-y-auto p-4 pb-20 md:p-6 lg:p-8 lg:pb-8">
				<div class="mx-auto h-full max-w-7xl">
					{@render children()}
				</div>
			</main>
		</div>

		<!-- Toasts -->
		<ToastContainer />
	</div>
{/if}
