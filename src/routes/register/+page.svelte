<script lang="ts">
	import { enhance } from '$app/forms';
	import type { ActionData } from './$types';
	import { Button } from '$lib/components/common';
	import ThemeToggle from '$lib/components/common/ThemeToggle.svelte';
	import {
		Cross,
		KeyRound,
		User,
		UserPlus,
		Store,
		Globe,
		Receipt,
		Eye,
		EyeOff,
		Check,
		X
	} from '@lucide/svelte';

	let { form }: { form: ActionData } = $props();
	let submitting = $state(false);
	let showPassword = $state(false);
	let showConfirmPassword = $state(false);

	let storeName = $state('');
	let storeSlug = $state('');
	let invoicePrefix = $state('');
	let manualSlugEdit = $state(false);

	let password = $state('');
	let confirmPassword = $state('');

	let passwordMatch = $derived(confirmPassword.length > 0 ? password === confirmPassword : null);

	function onStoreNameChange(val: string) {
		storeName = val;
		if (!manualSlugEdit) {
			storeSlug = val
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-+|-+$/g, '');
			if (!invoicePrefix || invoicePrefix.length <= 4) {
				invoicePrefix = storeSlug.substring(0, 4).toUpperCase();
			}
		}
	}
</script>

<svelte:head>
	<title>Register Pharmacy - MedStock ERP</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-surface-secondary p-4">
	<div class="w-full max-w-lg">
		<div class="bezel-outer shadow-xl">
			<div class="bezel-inner p-6 sm:p-8">
				<!-- Header with Theme Toggle -->
				<div class="flex items-center justify-between border-b border-border/60 pb-5 text-center">
					<div class="flex items-center gap-2.5">
						<div
							class="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-white shadow-xs"
						>
							<Cross class="h-5 w-5" />
						</div>
						<div class="text-left">
							<h1 class="text-base font-bold tracking-tight text-text-primary">MedStock ERP</h1>
							<p class="text-[11px] text-text-muted">Register New Pharmacy & Storefront</p>
						</div>
					</div>
					<ThemeToggle compact={true} />
				</div>

				<!-- Form -->
				<div class="pt-6">
					<form
						method="POST"
						use:enhance={() => {
							submitting = true;
							return async ({ update }) => {
								await update();
								submitting = false;
							};
						}}
						class="space-y-4"
					>
						{#if form?.error}
							<div
								class="animate-in fade-in-0 rounded-lg border border-danger/30 bg-danger-light/50 p-3 text-xs font-medium text-danger duration-150"
							>
								{form.error}
							</div>
						{/if}

						<!-- Store Details Section -->
						<div class="space-y-3 rounded-lg border border-border/70 bg-surface-secondary/40 p-3.5">
							<p class="text-xs font-bold tracking-wider text-accent uppercase">
								Store & Pharmacy Details
							</p>

							<div>
								<label for="storeName" class="mb-1 block text-xs font-semibold text-text-secondary"
									>Pharmacy / Store Name *</label
								>
								<div class="relative">
									<div
										class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
									>
										<Store class="h-4 w-4" />
									</div>
									<input
										type="text"
										name="storeName"
										id="storeName"
										data-testid="store-name-input"
										required
										value={storeName}
										oninput={(e) => onStoreNameChange((e.target as HTMLInputElement).value)}
										class="block w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 text-sm font-medium text-text-primary transition-all placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
										placeholder="e.g. RK Pharmacy"
									/>
								</div>
							</div>

							<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<div>
									<label
										for="storeSlug"
										class="mb-1 block text-xs font-semibold text-text-secondary"
										>Storefront Slug *</label
									>
									<div class="relative">
										<div
											class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
										>
											<Globe class="h-4 w-4" />
										</div>
										<input
											type="text"
											name="storeSlug"
											id="storeSlug"
											data-testid="store-slug-input"
											required
											bind:value={storeSlug}
											oninput={() => (manualSlugEdit = true)}
											class="block w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 font-mono text-xs font-medium text-text-primary transition-all placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
											placeholder="rk"
										/>
									</div>
								</div>

								<div>
									<label
										for="invoicePrefix"
										class="mb-1 block text-xs font-semibold text-text-secondary"
										>Invoice Prefix</label
									>
									<div class="relative">
										<div
											class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
										>
											<Receipt class="h-4 w-4" />
										</div>
										<input
											type="text"
											name="invoicePrefix"
											id="invoicePrefix"
											bind:value={invoicePrefix}
											class="block w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 font-mono text-xs font-medium text-text-primary uppercase transition-all placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
											placeholder="RK"
										/>
									</div>
								</div>
							</div>

							{#if storeSlug}
								<div
									class="flex items-center gap-1.5 rounded-md border border-border/40 bg-surface/70 px-2.5 py-1.5 font-mono text-[11px] text-text-muted"
								>
									<span class="text-text-secondary">E-commerce URL:</span>
									<span class="font-semibold text-accent">/shop/{storeSlug}</span>
								</div>
							{/if}
						</div>

						<!-- Admin Credentials Section -->
						<div class="space-y-3 rounded-lg border border-border/70 bg-surface-secondary/40 p-3.5">
							<p class="text-xs font-bold tracking-wider text-accent uppercase">Owner Account</p>

							<div>
								<label for="name" class="mb-1 block text-xs font-semibold text-text-secondary"
									>Owner Full Name *</label
								>
								<div class="relative">
									<div
										class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
									>
										<UserPlus class="h-4 w-4" />
									</div>
									<input
										type="text"
										name="name"
										id="name"
										data-testid="name-input"
										required
										autocomplete="name"
										class="block w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 text-sm font-medium text-text-primary transition-all placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
										placeholder="e.g. Ramesh Kumar"
									/>
								</div>
							</div>

							<div>
								<label for="username" class="mb-1 block text-xs font-semibold text-text-secondary"
									>Login Username *</label
								>
								<div class="relative">
									<div
										class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
									>
										<User class="h-4 w-4" />
									</div>
									<input
										type="text"
										name="username"
										id="username"
										data-testid="username-input"
										required
										autocomplete="username"
										class="block w-full rounded-lg border border-border bg-surface py-2 pr-3 pl-9 text-sm font-medium text-text-primary transition-all placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
										placeholder="e.g. ramesh_rk"
									/>
								</div>
							</div>

							<div>
								<label for="password" class="mb-1 block text-xs font-semibold text-text-secondary"
									>Password (min 8 chars) *</label
								>
								<div class="relative">
									<div
										class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
									>
										<KeyRound class="h-4 w-4" />
									</div>
									<input
										type={showPassword ? 'text' : 'password'}
										name="password"
										id="password"
										data-testid="password-input"
										bind:value={password}
										required
										autocomplete="new-password"
										class="block w-full rounded-lg border border-border bg-surface py-2 pr-10 pl-9 text-sm font-medium text-text-primary transition-all placeholder:text-text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
										placeholder="••••••••"
									/>
									<button
										type="button"
										class="pressable absolute inset-y-0 right-0 flex cursor-pointer items-center pr-3 text-text-muted hover:text-text-primary"
										onclick={() => (showPassword = !showPassword)}
										aria-label={showPassword ? 'Hide password' : 'Show password'}
									>
										{#if showPassword}
											<EyeOff class="h-4 w-4" />
										{:else}
											<Eye class="h-4 w-4" />
										{/if}
									</button>
								</div>
							</div>

							<div>
								<div class="mb-1 flex items-center justify-between">
									<label for="confirmPassword" class="text-xs font-semibold text-text-secondary">
										Confirm Password *
									</label>
									{#if passwordMatch === true}
										<span
											class="inline-flex items-center gap-1 text-[11px] font-medium text-success"
										>
											<Check class="h-3 w-3" /> Passwords match
										</span>
									{:else if passwordMatch === false}
										<span
											class="inline-flex items-center gap-1 text-[11px] font-medium text-danger"
										>
											<X class="h-3 w-3" /> Do not match
										</span>
									{/if}
								</div>
								<div class="relative">
									<div
										class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-text-muted"
									>
										<KeyRound class="h-4 w-4" />
									</div>
									<input
										type={showConfirmPassword ? 'text' : 'password'}
										name="confirmPassword"
										id="confirmPassword"
										data-testid="confirm-password-input"
										bind:value={confirmPassword}
										required
										autocomplete="new-password"
										class="block w-full rounded-lg border bg-surface py-2 pr-10 pl-9 text-sm font-medium text-text-primary transition-all placeholder:text-text-muted focus:ring-2 focus:outline-none {passwordMatch ===
										false
											? 'border-danger focus:border-danger focus:ring-danger/15'
											: 'border-border focus:border-accent focus:ring-accent/15'}"
										placeholder="••••••••"
									/>
									<button
										type="button"
										class="pressable absolute inset-y-0 right-0 flex cursor-pointer items-center pr-3 text-text-muted hover:text-text-primary"
										onclick={() => (showConfirmPassword = !showConfirmPassword)}
										aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
									>
										{#if showConfirmPassword}
											<EyeOff class="h-4 w-4" />
										{:else}
											<Eye class="h-4 w-4" />
										{/if}
									</button>
								</div>
							</div>
						</div>

						<div class="pt-2">
							<Button
								type="submit"
								variant="primary"
								data-testid="register-submit-button"
								class="w-full justify-center py-2.5 text-sm font-semibold"
								loading={submitting}
								disabled={submitting || passwordMatch === false}
							>
								Register Pharmacy & Start Billing
							</Button>
						</div>

						<div class="border-t border-border/60 pt-4 text-center text-xs text-text-muted">
							Already have an account?
							<a href="/login" class="ml-1 font-semibold text-accent hover:underline">
								Sign in here
							</a>
						</div>
					</form>
				</div>
			</div>
		</div>
	</div>
</div>
