<script lang="ts">
	import PageHeader from '#lib/components/app/PageHeader.svelte';
	import { deserialize, enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import IconCoin from '@tabler/icons-svelte/icons/coin';
	import IconExternalLink from '@tabler/icons-svelte/icons/external-link';
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let busy = $state('');
	let error = $state('');

	const start = async (taskId: string) => {
		busy = taskId;
		error = '';

		try {
			const body = new FormData();
			body.set('taskId', taskId);
			const response = await fetch('?/start', {
				method: 'POST',
				headers: { 'x-sveltekit-action': 'true' },
				body
			});
			const result = deserialize<{ url?: string }, { error?: string }>(await response.text());

			if (result.type === 'success' && result.data?.url) {
				window.open(result.data.url, '_blank', 'noopener,noreferrer');
			} else if (result.type === 'failure') {
				error = result.data?.error ?? 'Unable to start that task.';
			} else {
				error = 'Unable to start that task.';
			}
		} catch {
			error = 'Unable to start that task.';
		} finally {
			busy = '';
		}
	};

	const claim = async (taskId: string) => {
		busy = `claim:${taskId}`;
		error = '';

		try {
			const body = new FormData();
			body.set('taskId', taskId);
			const response = await fetch('?/claim', {
				method: 'POST',
				headers: { 'x-sveltekit-action': 'true' },
				body
			});
			const result = deserialize<{ reward?: number }, { error?: string }>(await response.text());

			if (result.type === 'success') {
				await invalidateAll();
			} else if (result.type === 'failure') {
				error = result.data?.error ?? 'Unable to claim that task.';
			} else {
				error = 'Unable to claim that task.';
			}
		} catch {
			error = 'Unable to claim that task.';
		} finally {
			busy = '';
		}
	};

	const available = (task: (typeof data.tasks)[number]) =>
		!task.nextAvailableAt || new Date(task.nextAvailableAt).getTime() <= Date.now();
</script>

<svelte:head>
	<title>Rewards - {data.branding.name}</title>
</svelte:head>

<div class="space-y-6">
	<PageHeader
		title="Rewards"
		description="Complete tasks, redeem vouchers and share credits with other members."
	>
		<div class="flex items-center gap-2 border border-white/10 bg-[#1a1a1a] px-4 py-2">
			<IconCoin class="size-4 text-amber-400" />
			<span class="text-lg font-semibold text-white">{data.balance}</span>
			<span class="text-[10px] tracking-widest text-white/40 uppercase">Credits</span>
		</div>
	</PageHeader>

	{#if error}
		<NoticeBanner tone="error" class="px-4 py-3 text-red-300">{error}</NoticeBanner>
	{/if}

	{#if data.verified}
		<NoticeBanner tone="success" class="px-4 py-3 text-emerald-300">
			Task verified. Your credits have been added automatically.
		</NoticeBanner>
	{/if}

	<section class="space-y-3">
		<div class="flex items-center gap-2">
			<IconExternalLink class="size-4 text-white/50" />
			<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">Tasks</h2>
		</div>

		{#if !data.tasksEnabled}
			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
				<Card.Content class="p-4 text-sm text-white/40">
				Tasks are currently disabled.
			</Card.Content></Card.Root>
		{:else if data.tasks.length === 0}
			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
				<Card.Content class="p-4 text-sm text-white/40">
				No tasks are available right now. Check back soon.
			</Card.Content></Card.Root>
		{:else}
			<div class="grid gap-3 sm:grid-cols-2">
				{#each data.tasks as task (task.id)}
					<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
						<Card.Content class="flex flex-1 flex-col justify-between p-4">
						<div>
							<div class="flex items-start justify-between gap-3">
								<div>
									<h3 class="text-sm font-semibold text-white">{task.title}</h3>
									<p class="mt-1 text-xs text-white/40">{task.description}</p>
								</div>
								<Badge variant="warning" class="shrink-0 py-1 font-sans text-[10px] font-semibold tracking-widest">
									+{task.reward}
								</Badge>
							</div>
							<div class="mt-3 flex flex-wrap gap-2 text-[10px] tracking-widest text-white/30 uppercase">
								<span>{task.provider}</span>
								<span>·</span>
								<span>{task.cooldownHours}h cooldown</span>
								{#if task.verified}
									<span>·</span>
									<span class="text-emerald-400">verified</span>
								{:else if task.startedAt}
									<span>·</span>
									<span>in progress</span>
								{/if}
							</div>
						</div>

						<div class="mt-4 flex items-center gap-2">
							<Button
								type="button"
								variant="outline"
								size="xs"
								disabled={!available(task) || busy === task.id}
								onclick={() => start(task.id)}
								class="flex-1 border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-40"
							>
								{busy === task.id ? 'Opening...' : 'Start task'}
							</Button>
							{#if !task.autoCredit}
								<Button
									type="button"
									variant="outline"
									size="xs"
									disabled={busy === `claim:${task.id}`}
									onclick={() => claim(task.id)}
									class="border border-white/10 px-3 py-1.5 text-[10px] font-semibold tracking-widest text-white/60 uppercase transition hover:border-white/20 hover:text-white disabled:opacity-40"
								>
									<IconCheck class="inline size-3" /> Claim
								</Button>
							{/if}
						</div>
						{#if task.autoCredit}
							<div class="mt-2 text-[10px] tracking-widest text-white/30 uppercase">
								Credits are added automatically after the Linkvertise step.
							</div>
						{/if}
						{#if !available(task)}
							<div class="mt-2 text-[10px] tracking-widest text-amber-400/70 uppercase">
								Available again {new Date(task.nextAvailableAt ?? '').toLocaleString()}
							</div>
						{/if}
					</Card.Content></Card.Root>
				{/each}
			</div>
		{/if}
	</section>
</div>
