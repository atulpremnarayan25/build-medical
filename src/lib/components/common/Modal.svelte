<script lang="ts">
	import type { Snippet } from 'svelte';
	import { X } from '@lucide/svelte';

	type ModalSize = 'sm' | 'md' | 'lg' | 'xl';

	interface ModalProps {
		open?: boolean;
		onclose?: () => void;
		title: string;
		size?: ModalSize;
		children: Snippet;
		footer?: Snippet;
	}

	let {
		open = $bindable(false),
		onclose,
		title,
		size = 'md',
		children,
		footer
	}: ModalProps = $props();

	const sizeClasses: Record<ModalSize, string> = {
		sm: 'max-w-sm',
		md: 'max-w-lg',
		lg: 'max-w-2xl',
		xl: 'max-w-4xl'
	};

	function handleClose() {
		open = false;
		onclose?.();
	}

	function isTopmostModal(): boolean {
		if (!dialogEl) return false;
		const modals = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
		const topModal = modals[modals.length - 1];
		return Boolean(topModal && topModal.contains(dialogEl));
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (!open || !isTopmostModal()) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			handleClose();
			return;
		}
		if (e.key === 'Tab' && dialogEl) {
			const focusable = dialogEl.querySelectorAll<HTMLElement>(
				'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
			);
			if (focusable.length === 0) return;
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		}
	}

	function handleBackdropClick(e: MouseEvent) {
		if (e.target === e.currentTarget) {
			handleClose();
		}
	}

	let dialogEl: HTMLDivElement | undefined = $state();
	let previouslyFocused: HTMLElement | null = null;

	$effect(() => {
		if (!open) return;
		previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		const prevCount = Number(document.body.dataset.modalCount || '0');
		document.body.dataset.modalCount = String(prevCount + 1);
		document.body.style.overflow = 'hidden';

		queueMicrotask(() => {
			if (!dialogEl) return;
			const autoFocusTarget =
				dialogEl.querySelector<HTMLElement>('[autofocus]') ||
				dialogEl.querySelector<HTMLElement>(
					'input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
				) ||
				dialogEl.querySelector<HTMLElement>('button:not([disabled])');
			(autoFocusTarget || dialogEl).focus();
		});

		return () => {
			const nextCount = Math.max(0, Number(document.body.dataset.modalCount || '1') - 1);
			document.body.dataset.modalCount = String(nextCount);
			if (nextCount === 0) {
				document.body.style.overflow = '';
			}
			previouslyFocused?.focus();
			previouslyFocused = null;
		};
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs transition-all duration-150"
		role="dialog"
		aria-modal="true"
		aria-label={title}
		tabindex="-1"
		onclick={handleBackdropClick}
	>
		<div
			bind:this={dialogEl}
			tabindex="-1"
			class="w-full overflow-hidden rounded-2xl border border-border bg-surface-overlay shadow-2xl outline-none {sizeClasses[
				size
			]}"
		>
			<!-- Header -->
			<div
				class="flex items-center justify-between border-b border-border/80 bg-surface/50 px-6 py-4"
			>
				<h2 class="text-base font-semibold tracking-tight text-text-primary">{title}</h2>
				<button
					type="button"
					class="pressable cursor-pointer rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
					onclick={handleClose}
					aria-label="Close dialog"
				>
					<X class="h-4 w-4" />
				</button>
			</div>

			<!-- Body -->
			<div class="max-h-[80vh] overflow-y-auto px-6 py-5">
				{@render children()}
			</div>

			<!-- Footer -->
			{#if footer}
				<div
					class="flex items-center justify-end gap-2.5 border-t border-border/80 bg-surface/30 px-6 py-4"
				>
					{@render footer()}
				</div>
			{/if}
		</div>
	</div>
{/if}
