<script lang="ts">
	import {
		ShoppingBag,
		Search,
		Phone,
		MapPin,
		ShieldCheck,
		Plus,
		Minus,
		Trash2,
		CheckCircle2,
		AlertCircle,
		ArrowRight,
		FileText,
		X,
		Send,
		PackageCheck
	} from '@lucide/svelte';

	let { data } = $props();

	let searchQuery = $state('');
	let selectedCategory = $state('all');
	let cartOpen = $state(false);
	let checkoutModalOpen = $state(false);
	let orderSuccess: any = $state(null);

	// Cart item interface: id -> { product, quantity }
	let cart = $state<Record<string, { product: any; quantity: number }>>({});

	// Checkout form fields
	let customerName = $state('');
	let customerPhone = $state('');
	let deliveryAddress = $state('');
	let orderNotes = $state('');
	let isSubmitting = $state(false);
	let checkoutError = $state('');

	let filteredProducts = $derived.by(() => {
		return data.products.filter((p: any) => {
			const matchesCategory = selectedCategory === 'all' || p.category === selectedCategory;
			const q = searchQuery.toLowerCase().trim();
			const matchesSearch =
				!q ||
				p.name.toLowerCase().includes(q) ||
				(p.genericName && p.genericName.toLowerCase().includes(q)) ||
				(p.manufacturer && p.manufacturer.toLowerCase().includes(q));
			return matchesCategory && matchesSearch;
		});
	});

	let cartItems = $derived(Object.values(cart));
	let cartItemCount = $derived(cartItems.reduce((sum, item) => sum + item.quantity, 0));
	let cartSubtotal = $derived(
		cartItems.reduce((sum, item) => sum + item.product.sellingRate * item.quantity, 0)
	);

	function addToCart(product: any) {
		if (cart[product.id]) {
			cart[product.id].quantity += 1;
		} else {
			cart[product.id] = { product, quantity: 1 };
		}
	}

	function updateCartQuantity(productId: string, delta: number) {
		if (!cart[productId]) return;
		const newQty = cart[productId].quantity + delta;
		if (newQty <= 0) {
			delete cart[productId];
		} else {
			cart[productId].quantity = newQty;
		}
	}

	function removeFromCart(productId: string) {
		delete cart[productId];
	}

	async function submitOrder() {
		checkoutError = '';
		if (!customerName.trim()) {
			checkoutError = 'Please enter your full name';
			return;
		}
		const cleanPhone = customerPhone.replace(/\D/g, '');
		if (cleanPhone.length < 10) {
			checkoutError = 'Please enter a valid 10-digit mobile number';
			return;
		}

		if (cartItems.length === 0) {
			checkoutError = 'Your cart is empty';
			return;
		}

		isSubmitting = true;
		try {
			const res = await fetch(`/api/storefront/${data.store.slug}/orders`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					customerName: customerName.trim(),
					customerPhone: cleanPhone,
					deliveryAddress: deliveryAddress.trim(),
					notes: orderNotes.trim(),
					items: cartItems.map((item) => ({
						productId: item.product.id,
						quantity: item.quantity
					}))
				})
			});

			const json = await res.json();
			if (!res.ok || json.error) {
				checkoutError = json.error?.message || 'Failed to place order';
			} else {
				orderSuccess = json.data;
				cart = {};
				checkoutModalOpen = false;
				cartOpen = false;
			}
		} catch (err: any) {
			checkoutError = err.message || 'Network error occurred';
		} finally {
			isSubmitting = false;
		}
	}
</script>

<svelte:head>
	<title>{data.store.name} - Online Pharmacy Storefront</title>
	<meta
		name="description"
		content={data.store.description ||
			`Order genuine medicines and healthcare essentials online from ${data.store.name}`}
	/>
</svelte:head>

<div class="min-h-screen bg-slate-50 text-slate-900 antialiased">
	<!-- Top Navigation Bar -->
	<header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
		<div class="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
			<div class="flex items-center gap-3">
				<div
					class="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 font-bold text-white shadow-sm"
				>
					{data.store.name.substring(0, 2).toUpperCase()}
				</div>
				<div>
					<div class="flex items-center gap-1.5">
						<h1 class="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
							{data.store.name}
						</h1>
						<span
							title="Verified Licensed Pharmacy"
							class="inline-flex items-center gap-0.5 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-700"
						>
							<ShieldCheck class="h-3 w-3 text-teal-600" />
							Verified
						</span>
					</div>
					{#if data.store.address}
						<p class="line-clamp-1 flex items-center gap-1 text-[11px] text-slate-500">
							<MapPin class="h-3 w-3 shrink-0" />
							{data.store.address}
						</p>
					{/if}
				</div>
			</div>

			<div class="flex items-center gap-2 sm:gap-3">
				{#if data.store.phone}
					<a
						href="tel:{data.store.phone}"
						class="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:flex"
					>
						<Phone class="h-3.5 w-3.5 text-teal-600" />
						{data.store.phone}
					</a>
				{/if}

				<button
					onclick={() => (cartOpen = true)}
					class="relative flex items-center gap-2 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-700"
					aria-label="View Cart"
				>
					<ShoppingBag class="h-4 w-4" />
					<span class="hidden sm:inline">Cart</span>
					{#if cartItemCount > 0}
						<span
							class="flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[11px] font-black text-amber-950"
						>
							{cartItemCount}
						</span>
					{/if}
				</button>
			</div>
		</div>
	</header>

	<!-- Storefront Hero Banner -->
	<section class="border-b border-slate-200 bg-linear-to-b from-teal-50/60 to-white py-8 sm:py-10">
		<div class="mx-auto max-w-7xl px-4 sm:px-6">
			<div class="max-w-2xl">
				<h2 class="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
					Genuine Medicines Delivered Fresh.
				</h2>
				<p class="mt-2 text-xs text-slate-600 sm:text-sm">
					{data.store.description ||
						'Order authentic prescriptions and wellness essentials directly from our licensed counter with fast fulfillment.'}
				</p>

				<!-- Live Search Bar -->
				<div class="relative mt-5">
					<div
						class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400"
					>
						<Search class="h-4 w-4" />
					</div>
					<input
						type="text"
						bind:value={searchQuery}
						placeholder="Search by medicine name, salt / composition (e.g. Paracetamol), or brand..."
						class="w-full rounded-xl border border-slate-200 bg-white py-3 pr-4 pl-10 text-xs font-medium text-slate-800 shadow-xs placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none sm:text-sm"
					/>
				</div>
			</div>

			<!-- Category Filter Pills -->
			{#if data.categories.length > 0}
				<div class="mt-6 flex flex-wrap gap-2">
					<button
						onclick={() => (selectedCategory = 'all')}
						class="rounded-lg px-3 py-1.5 text-xs font-bold transition {selectedCategory === 'all'
							? 'bg-teal-600 text-white shadow-xs'
							: 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}"
					>
						All Products ({data.products.length})
					</button>
					{#each data.categories as cat}
						<button
							onclick={() => (selectedCategory = cat)}
							class="rounded-lg px-3 py-1.5 text-xs font-bold transition {selectedCategory === cat
								? 'bg-teal-600 text-white shadow-xs'
								: 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}"
						>
							{cat}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</section>

	<!-- Main Products Catalog -->
	<main class="mx-auto max-w-7xl px-4 py-8 sm:px-6">
		{#if filteredProducts.length === 0}
			<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
				<AlertCircle class="mx-auto h-10 w-10 text-slate-400" />
				<h3 class="mt-3 text-sm font-bold text-slate-800">No matching medicines found</h3>
				<p class="mt-1 text-xs text-slate-500">
					Try clearing your search query or choosing a different category.
				</p>
			</div>
		{:else}
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
				{#each filteredProducts as product (product.id)}
					<div
						class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-teal-300 hover:shadow-md"
					>
						<div>
							<div class="flex items-start justify-between gap-2">
								<span
									class="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold tracking-wider text-slate-600 uppercase"
								>
									{product.category}
								</span>
								{#if product.prescriptionRequired}
									<span
										title="Prescription Required under Drug Rules"
										class="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700"
									>
										Rx Required
									</span>
								{/if}
							</div>

							<h3 class="mt-2.5 line-clamp-1 text-sm font-bold text-slate-900">
								{product.name}
							</h3>
							{#if product.genericName}
								<p class="line-clamp-1 text-[11px] text-slate-500">
									{product.genericName}
								</p>
							{/if}
							{#if product.manufacturer}
								<p class="mt-1 text-[10px] font-medium text-slate-400">
									By {product.manufacturer}
								</p>
							{/if}
						</div>

						<div class="mt-4 border-t border-slate-100 pt-3">
							<div class="flex items-baseline justify-between">
								<div>
									<span class="text-base font-extrabold text-slate-900">
										₹{product.sellingRate.toFixed(2)}
									</span>
									{#if product.mrp > product.sellingRate}
										<span class="ml-1 text-xs text-slate-400 line-through">
											₹{product.mrp.toFixed(2)}
										</span>
										<span class="ml-1 text-[10px] font-bold text-emerald-600">
											{Math.round(((product.mrp - product.sellingRate) / product.mrp) * 100)}% OFF
										</span>
									{/if}
								</div>
								<span class="text-[10px] text-slate-400">
									Per {product.baseUnit}
								</span>
							</div>

							<div class="mt-3">
								{#if !product.inStock}
									<button
										disabled
										class="w-full cursor-not-allowed rounded-lg bg-slate-100 py-2 text-xs font-bold text-slate-400"
									>
										Out of Stock
									</button>
								{:else if cart[product.id]}
									<div
										class="flex items-center justify-between rounded-lg border border-teal-600 bg-teal-50 px-2 py-1"
									>
										<button
											onclick={() => updateCartQuantity(product.id, -1)}
											class="rounded p-1 text-teal-700 hover:bg-teal-100"
											aria-label="Decrease quantity"
										>
											<Minus class="h-3.5 w-3.5" />
										</button>
										<span class="text-xs font-bold text-teal-900">
											{cart[product.id].quantity}
										</span>
										<button
											onclick={() => updateCartQuantity(product.id, 1)}
											class="rounded p-1 text-teal-700 hover:bg-teal-100"
											aria-label="Increase quantity"
										>
											<Plus class="h-3.5 w-3.5" />
										</button>
									</div>
								{:else}
									<button
										onclick={() => addToCart(product)}
										class="w-full rounded-lg bg-teal-600 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-teal-700"
									>
										Add to Cart
									</button>
								{/if}
							</div>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</main>

	<!-- Cart Drawer / Sidebar -->
	{#if cartOpen}
		<div class="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
			<div class="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
				<div class="flex items-center justify-between border-b border-slate-200 px-5 py-4">
					<div class="flex items-center gap-2">
						<ShoppingBag class="h-5 w-5 text-teal-600" />
						<h3 class="text-base font-bold text-slate-900">Your Medicine Cart</h3>
					</div>
					<button
						onclick={() => (cartOpen = false)}
						class="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
						aria-label="Close cart"
					>
						<X class="h-5 w-5" />
					</button>
				</div>

				<div class="flex-1 space-y-4 overflow-y-auto p-5">
					{#if cartItems.length === 0}
						<div class="py-12 text-center">
							<ShoppingBag class="mx-auto h-12 w-12 text-slate-300" />
							<p class="mt-3 text-sm font-bold text-slate-700">Your cart is empty</p>
							<p class="text-xs text-slate-400">Add medicines from the catalog to order.</p>
						</div>
					{:else}
						{#each cartItems as item (item.product.id)}
							<div
								class="flex items-center justify-between rounded-xl border border-slate-200 p-3 shadow-xs"
							>
								<div class="flex-1 pr-3">
									<h4 class="text-xs font-bold text-slate-900">{item.product.name}</h4>
									<p class="text-[11px] text-slate-500">
										₹{item.product.sellingRate.toFixed(2)} each
									</p>
								</div>
								<div class="flex items-center gap-2">
									<div class="flex items-center rounded-lg border border-slate-200 bg-slate-50">
										<button
											onclick={() => updateCartQuantity(item.product.id, -1)}
											class="p-1 text-slate-600 hover:text-slate-900"
											aria-label="Decrease quantity"
										>
											<Minus class="h-3 w-3" />
										</button>
										<span class="px-2 text-xs font-bold text-slate-800">{item.quantity}</span>
										<button
											onclick={() => updateCartQuantity(item.product.id, 1)}
											class="p-1 text-slate-600 hover:text-slate-900"
											aria-label="Increase quantity"
										>
											<Plus class="h-3 w-3" />
										</button>
									</div>
									<button
										onclick={() => removeFromCart(item.product.id)}
										class="p-1 text-slate-400 hover:text-red-600"
										aria-label="Remove item"
									>
										<Trash2 class="h-4 w-4" />
									</button>
								</div>
							</div>
						{/each}
					{/if}
				</div>

				{#if cartItems.length > 0}
					<div class="border-t border-slate-200 bg-slate-50 p-5">
						<div class="flex items-center justify-between text-sm font-bold text-slate-900">
							<span>Order Subtotal</span>
							<span>₹{cartSubtotal.toFixed(2)}</span>
						</div>
						<p class="mt-1 text-[11px] text-slate-500">
							Final taxes and delivery charges (if any) are confirmed by the pharmacy counter.
						</p>
						<button
							onclick={() => {
								checkoutModalOpen = true;
								cartOpen = false;
							}}
							class="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-3 text-sm font-bold text-white shadow-sm hover:bg-teal-700"
						>
							Proceed to Checkout
							<ArrowRight class="h-4 w-4" />
						</button>
					</div>
				{/if}
			</div>
		</div>
	{/if}

	<!-- Checkout Modal -->
	{#if checkoutModalOpen}
		<div
			class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
		>
			<div class="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
				<div class="flex items-center justify-between border-b border-slate-200 pb-4">
					<h3 class="text-base font-bold text-slate-900">Complete Your Pharmacy Order</h3>
					<button
						onclick={() => (checkoutModalOpen = false)}
						class="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
					>
						<X class="h-5 w-5" />
					</button>
				</div>

				{#if checkoutError}
					<div
						class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
					>
						{checkoutError}
					</div>
				{/if}

				<form
					onsubmit={(e) => {
						e.preventDefault();
						submitOrder();
					}}
					class="mt-4 space-y-3.5"
				>
					<div>
						<label for="order-name" class="mb-1 block text-xs font-semibold text-slate-700"
							>Patient / Customer Full Name *</label
						>
						<input
							id="order-name"
							type="text"
							required
							bind:value={customerName}
							placeholder="e.g. Rohan Sharma"
							class="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
						/>
					</div>

					<div>
						<label for="order-phone" class="mb-1 block text-xs font-semibold text-slate-700"
							>Mobile Phone Number (10 Digits) *</label
						>
						<input
							id="order-phone"
							type="tel"
							required
							bind:value={customerPhone}
							placeholder="e.g. 9876543210"
							class="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
						/>
					</div>

					<div>
						<label for="order-address" class="mb-1 block text-xs font-semibold text-slate-700"
							>Delivery Address (Leave blank for counter pickup)</label
						>
						<textarea
							id="order-address"
							bind:value={deliveryAddress}
							rows="2"
							placeholder="House/Flat number, Street name, Landmark, Pin code"
							class="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
						></textarea>
					</div>

					<div>
						<label for="order-notes" class="mb-1 block text-xs font-semibold text-slate-700"
							>Special Instructions / Doctor Notes</label
						>
						<input
							id="order-notes"
							type="text"
							bind:value={orderNotes}
							placeholder="e.g. Please bring change for 500"
							class="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-none"
						/>
					</div>

					<div
						class="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-800"
					>
						<span>Total Payable at Delivery / Counter:</span>
						<span class="text-sm font-extrabold">₹{cartSubtotal.toFixed(2)}</span>
					</div>

					<div class="mt-5 flex justify-end gap-2.5">
						<button
							type="button"
							onclick={() => (checkoutModalOpen = false)}
							class="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={isSubmitting}
							class="rounded-lg bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
						>
							{isSubmitting ? 'Placing Order...' : 'Confirm & Place Order'}
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}

	<!-- Order Placed Success Modal -->
	{#if orderSuccess}
		<div
			class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
		>
			<div class="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-2xl">
				<div
					class="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"
				>
					<CheckCircle2 class="h-8 w-8" />
				</div>
				<h3 class="mt-4 text-lg font-black text-slate-900">Order Placed Successfully!</h3>
				<p class="mt-1 text-xs text-slate-500">
					Your order has been routed to the counter pharmacist at <span
						class="font-bold text-slate-800">{data.store.name}</span
					>.
				</p>

				<div
					class="mt-4 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs"
				>
					<div class="flex justify-between">
						<span class="text-slate-500">Invoice / Order Ref:</span>
						<span class="font-mono font-bold text-slate-900">{orderSuccess.invoiceNumber}</span>
					</div>
					<div class="flex justify-between">
						<span class="text-slate-500">Estimated Total:</span>
						<span class="font-bold text-emerald-700">₹{orderSuccess.totalAmount.toFixed(2)}</span>
					</div>
					<div class="flex justify-between">
						<span class="text-slate-500">Fulfillment Status:</span>
						<span class="font-bold text-amber-600 uppercase">Received & Preparing</span>
					</div>
				</div>

				<div class="mt-6 flex flex-col gap-2">
					{#if data.store.phone}
						<a
							href="https://wa.me/91{data.store.phone.replace(/\D/g, '')}?text={encodeURIComponent(
								`Hello ${data.store.name}, I placed an online order #${orderSuccess.invoiceNumber} for ₹${orderSuccess.totalAmount.toFixed(2)}. Please confirm fulfillment.`
							)}"
							target="_blank"
							rel="noreferrer"
							class="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
						>
							<Send class="h-4 w-4" />
							Confirm on WhatsApp
						</a>
					{/if}

					<button
						onclick={() => (orderSuccess = null)}
						class="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
					>
						Back to Storefront
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>
