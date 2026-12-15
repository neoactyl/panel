<script lang="ts">
	import { goto } from '$app/navigation';
	import { adapter } from '#lib/adapter/client.ts';
	import { Button } from '#lib/components/ui/button/index.js';
	import { panelPrompts } from './prompts.svelte.ts';
	import { handlePanelResult } from './runtime.ts';
	import { safeExternalUrl, safeInternalPath } from '#lib/client/url-policy.ts';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';

	let busy = $state(false);
	let error = $state('');
	let activeId = '';
	let dialogEl = $state<HTMLDivElement | null>(null);
	let previouslyFocused: HTMLElement | null = null;

	const prompt = $derived(panelPrompts.all[0]);

	$effect(() => {
		const id = prompt?.id ?? '';

		if (id !== activeId) {
			activeId = id;
			busy = false;
			error = '';
			if (id) {
				previouslyFocused =
					document.activeElement instanceof HTMLElement ? document.activeElement : null;
				queueMicrotask(() => dialogEl?.focus());
			} else if (previouslyFocused) {
				previouslyFocused.focus?.();
				previouslyFocused = null;
			}
		}
	});

	const toneClass: Record<string, string> = {
		info: 'border-indigo-500/40',
		warning: 'border-amber-500/40',
		danger: 'border-red-500/40'
	};

	const confirm = async () => {
		if (!prompt || busy) return;

		if (prompt.href) {
			if (prompt.external) {
				const url = safeExternalUrl(prompt.href);
				if (url !== '#') window.open(url, '_blank', 'noopener,noreferrer');
			} else {
				const path = safeInternalPath(prompt.href);
				if (path) await goto(path);
			}

			panelPrompts.dismiss(prompt.id);
			return;
		}

		if (!prompt.actionId) {
			panelPrompts.dismiss(prompt.id);
			return;
		}

		busy = true;
		error = '';

		try {
			const result = await adapter.runPanelAction({
				scope: prompt.scope,
				serverId: prompt.serverId,
				promptId: prompt.id,
				actionId: prompt.actionId
			});

			panelPrompts.dismiss(prompt.id);
			await handlePanelResult(result);
		} catch (cause) {
			error = cause instanceof Error ? cause.message : 'Action failed.';
		} finally {
			busy = false;
		}
	};

	const cancel = () => {
		if (!prompt || prompt.dismissible === false) return;
		panelPrompts.dismiss(prompt.id);
	};
</script>

{#if prompt}
	<div
		bind:this={dialogEl}
		tabindex="-1"
		class="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 outline-none"
		role="dialog"
		aria-modal="true"
		aria-labelledby="panel-prompt-title"
	>
		<div
			class="w-full max-w-md border bg-[#1a1a1a] p-5 shadow-2xl {toneClass[prompt.tone ?? 'info']}"
		>
			<h2 id="panel-prompt-title" class="text-base font-bold text-white">{prompt.title}</h2>
			<p class="mt-2 text-sm leading-relaxed whitespace-pre-line text-white/60">
				{prompt.message}
				{#if prompt.link}
					<a
						href={safeExternalUrl(prompt.link.href)}
						target="_blank"
						rel="noreferrer"
						class="text-indigo-300 underline underline-offset-2 hover:text-indigo-200"
					>
						{prompt.link.label}
					</a>
				{/if}
			</p>

			{#if error}
				<NoticeBanner tone="error" class="mt-3">
					{error}
				</NoticeBanner>
			{/if}

			<div class="mt-4 flex justify-end gap-2">
				{#if prompt.dismissible !== false}
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						onclick={cancel}
						class="normal-case tracking-normal"
					>
						{prompt.cancelLabel ?? 'Cancel'}
					</Button>
				{/if}
				<Button
					type="button"
					disabled={busy}
					onclick={confirm}
					class="bg-indigo-500 text-white hover:bg-indigo-400"
				>
					{busy ? 'Working...' : (prompt.confirmLabel ?? 'Continue')}
				</Button>
			</div>
		</div>
	</div>
{/if}
