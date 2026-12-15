<script lang="ts">
	import { superForm, fieldProxy } from 'sveltekit-superforms';
	import { untrack } from 'svelte';
	import { zod4Client } from 'sveltekit-superforms/adapters';
	import { grantSchema, userQuotaSchema } from '#lib/schemas.ts';
	import { formatDateOrDash, formatMegabytes } from '#lib/format.ts';
	import * as Table from '#lib/components/ui/table/index.js';
	import IconArrowLeft from '@tabler/icons-svelte/icons/arrow-left';
	import IconChartBar from '@tabler/icons-svelte/icons/chart-bar';
	import IconCoins from '@tabler/icons-svelte/icons/coins';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data }: PageProps = $props();

	const quotaSf = superForm(untrack(() => data.quotaForm), {
		id: 'quota',
		validators: zod4Client(userQuotaSchema)
	});
	const { enhance: enhanceQuota, message: quotaMessage, errors: quotaErrors } = quotaSf;
	const quotaCpu = fieldProxy(quotaSf, 'cpu');
	const quotaMemory = fieldProxy(quotaSf, 'memory');
	const quotaDisk = fieldProxy(quotaSf, 'disk');
	const quotaMaxServers = fieldProxy(quotaSf, 'maxServers');
	const quotaMaxDatabases = fieldProxy(quotaSf, 'maxDatabases');
	const quotaMaxAllocations = fieldProxy(quotaSf, 'maxAllocations');

	const grant = superForm(untrack(() => data.grantForm), {
		id: 'grant',
		validators: zod4Client(grantSchema)
	});
	const { enhance: enhanceGrant, message: grantMessage, errors: grantErrors, submitting: granting } = grant;
	const grantAmount = fieldProxy(grant, 'amount');
	const grantDescription = fieldProxy(grant, 'description');

</script>

<svelte:head>
	<title>Resources - {data.target.name} - {data.branding.name}</title>
</svelte:head>

<div class="space-y-5">
	<a
		href="/admin/users"
		class="inline-flex items-center gap-2 text-xs font-semibold text-white/50 transition hover:text-white"
	>
		<IconArrowLeft class="h-3.5 w-3.5" />
		Back to users
	</a>

	{#if $quotaMessage && typeof $quotaMessage !== 'string'}
		<NoticeBanner tone={$quotaMessage.status === 'error' ? 'error' : 'success'}>
			{$quotaMessage.text}
		</NoticeBanner>
	{/if}
	{#if $grantMessage && typeof $grantMessage !== 'string'}
		<NoticeBanner tone={$grantMessage.status === 'error' ? 'error' : 'success'}>
			{$grantMessage.text}
		</NoticeBanner>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<h2 class="text-sm font-bold text-white">{data.target.name ?? data.target.email}</h2>
				<p class="mt-1 text-xs text-white/40">{data.target.email}</p>
				{#if data.panelUserId}
					<p class="mt-1 font-mono text-[10px] text-white/30">
						Panel account: {data.panelUserId}
					</p>
				{:else}
					<p class="mt-1 text-[11px] text-white/30">No linked panel account.</p>
				{/if}
			</div>
			<Badge variant={data.effective.overridden ? 'primary' : 'default'}>
				{data.effective.overridden ? 'Custom limits' : 'Global defaults'}
			</Badge>
		</div>

		<div class="mt-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
			<div class="border border-white/10 bg-[#121212] px-3 py-2">
				<p class="text-[10px] tracking-widest text-white/35 uppercase">CPU</p>
				<p class="mt-1 text-sm font-semibold text-white">{data.effective.cpu}%</p>
			</div>
			<div class="border border-white/10 bg-[#121212] px-3 py-2">
				<p class="text-[10px] tracking-widest text-white/35 uppercase">Memory</p>
				<p class="mt-1 text-sm font-semibold text-white">
					{formatMegabytes(data.effective.memory)}
				</p>
			</div>
			<div class="border border-white/10 bg-[#121212] px-3 py-2">
				<p class="text-[10px] tracking-widest text-white/35 uppercase">Disk</p>
				<p class="mt-1 text-sm font-semibold text-white">
					{formatMegabytes(data.effective.disk)}
				</p>
			</div>
			<div class="border border-white/10 bg-[#121212] px-3 py-2">
				<p class="text-[10px] tracking-widest text-white/35 uppercase">Server slots</p>
				<p class="mt-1 text-sm font-semibold text-white">
					{data.effective.maxServers > 0 ? data.effective.maxServers : 'Unlimited'}
				</p>
			</div>
			<div class="border border-white/10 bg-[#121212] px-3 py-2">
				<p class="text-[10px] tracking-widest text-white/35 uppercase">Databases</p>
				<p class="mt-1 text-sm font-semibold text-white">
					{data.effective.maxDatabases > 0
						? `${data.effective.maxDatabases} / server`
						: 'Unlimited'}
				</p>
			</div>
			<div class="border border-white/10 bg-[#121212] px-3 py-2">
				<p class="text-[10px] tracking-widest text-white/35 uppercase">Extra ports</p>
				<p class="mt-1 text-sm font-semibold text-white">
					{data.effective.maxAllocations > 0
						? `${data.effective.maxAllocations} / server`
						: 'Unlimited'}
				</p>
			</div>
		</div>
	</Card.Content></Card.Root>

	{#if data.credits.enabled}
		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex items-center gap-2">
					<IconCoins class="h-4 w-4 text-amber-300/80" />
					<h2 class="text-sm font-bold text-white">Credits</h2>
				</div>
				<p class="text-sm font-semibold text-white">
					{data.credits.balance.toLocaleString()}
					{data.credits.currency}
				</p>
			</div>

			<form method="POST" action="?/grant" use:enhanceGrant class="mt-4 grid gap-3 sm:grid-cols-[160px_1fr_auto]">
				<div class="block">
					<Label class="text-white/40">Amount</Label>
					<Input
						name="amount"
						type="number"
						min={1}
						required
						bind:value={$grantAmount}
						class="mt-1"
					/>
					{#if $grantErrors.amount}
						<span class="mt-1 block text-xs text-red-300">{$grantErrors.amount.join(' ')}</span>
					{/if}
				</div>
				<div class="block">
					<Label class="text-white/40">Note</Label>
					<Input
						name="description"
						maxlength={200}
						placeholder="Optional"
						bind:value={$grantDescription}
						class="mt-1"
					/>
				</div>
				<Button
					variant="outline"
					size="sm"
					type="submit"
					disabled={$granting}
					class="mt-5 self-start border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20"
				>
					Grant credits
				</Button>
			</form>

			{#if data.credits.transactions.length > 0}
				<div class="mt-4">
					<Table.Root class="w-full min-w-[420px] text-left text-xs">
						<Table.Header class="text-[10px] tracking-widest text-white/35 uppercase">
							<Table.Row class="border-b border-white/10 hover:bg-transparent">
								<Table.Head class="px-0 py-2 pr-3 font-semibold">Amount</Table.Head>
								<Table.Head class="px-0 py-2 pr-3 font-semibold">Kind</Table.Head>
								<Table.Head class="px-0 py-2 pr-3 font-semibold">Description</Table.Head>
								<Table.Head class="px-0 py-2 font-semibold">When</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each data.credits.transactions as entry (entry.id)}
								<Table.Row class="border-b border-white/5 last:border-0">
									<Table.Cell class="px-0 py-2 pr-3 font-semibold {entry.amount >= 0 ? 'text-emerald-300' : 'text-red-300'}">
										{entry.amount >= 0 ? '+' : ''}{entry.amount}
									</Table.Cell>
									<Table.Cell class="px-0 py-2 pr-3 text-white/50">{entry.kind}</Table.Cell>
									<Table.Cell class="px-0 py-2 pr-3 text-white/50">{entry.description || '-'}</Table.Cell>
									<Table.Cell class="px-0 py-2 text-white/35">{formatDateOrDash(entry.createdAt)}</Table.Cell>
								</Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>
			{/if}
		</Card.Content></Card.Root>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
	<form method="POST" action="?/save" use:enhanceQuota>
		<div class="flex items-center gap-2">
			<IconChartBar class="h-4 w-4 text-white/30" />
			<h2 class="text-sm font-bold text-white">Resource overrides</h2>
		</div>
		<p class="mt-1 text-xs text-white/40">
			Leave a field blank to inherit the global default. Set server slots, databases, or extra
			ports to 0 for unlimited.
		</p>

		<div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<div class="block">
				<Label class="text-white/40">CPU %</Label>
				<Input
					name="cpu"
					type="number"
					min={1}
					step={1}
					bind:value={$quotaCpu}
					placeholder={String(data.defaults.cpu)}
					class="mt-1"
				/>
				{#if $quotaErrors.cpu}
					<span class="mt-1 block text-xs text-red-300">{$quotaErrors.cpu.join(' ')}</span>
				{/if}
			</div>
			<div class="block">
				<Label class="text-white/40">Memory MB</Label>
				<Input
					name="memory"
					type="number"
					min={1}
					step={1}
					bind:value={$quotaMemory}
					placeholder={String(data.defaults.memory)}
					class="mt-1"
				/>
				{#if $quotaErrors.memory}
					<span class="mt-1 block text-xs text-red-300">{$quotaErrors.memory.join(' ')}</span>
				{/if}
			</div>
			<div class="block">
				<Label class="text-white/40">Disk MB</Label>
				<Input
					name="disk"
					type="number"
					min={1}
					step={1}
					bind:value={$quotaDisk}
					placeholder={String(data.defaults.disk)}
					class="mt-1"
				/>
				{#if $quotaErrors.disk}
					<span class="mt-1 block text-xs text-red-300">{$quotaErrors.disk.join(' ')}</span>
				{/if}
			</div>
			<div class="block">
				<Label class="text-white/40">Server slots</Label>
				<Input
					name="maxServers"
					type="number"
					min={0}
					step={1}
					bind:value={$quotaMaxServers}
					placeholder={String(data.defaults.maxServers)}
					class="mt-1"
				/>
				{#if $quotaErrors.maxServers}
					<span class="mt-1 block text-xs text-red-300">{$quotaErrors.maxServers.join(' ')}</span>
				{/if}
			</div>
			<div class="block">
				<Label class="text-white/40">Databases / server</Label>
				<Input
					name="maxDatabases"
					type="number"
					min={0}
					step={1}
					bind:value={$quotaMaxDatabases}
					placeholder={String(data.defaults.maxDatabases)}
					class="mt-1"
				/>
				{#if $quotaErrors.maxDatabases}
					<span class="mt-1 block text-xs text-red-300">{$quotaErrors.maxDatabases.join(' ')}</span>
				{/if}
			</div>
			<div class="block">
				<Label class="text-white/40">Extra allocations / server</Label>
				<Input
					name="maxAllocations"
					type="number"
					min={0}
					step={1}
					bind:value={$quotaMaxAllocations}
					placeholder={String(data.defaults.maxAllocations)}
					class="mt-1"
				/>
				{#if $quotaErrors.maxAllocations}
					<span class="mt-1 block text-xs text-red-300">{$quotaErrors.maxAllocations.join(' ')}</span>
				{/if}
			</div>
		</div>

		<div class="mt-5 flex flex-wrap gap-2">
			<Button
				variant="outline"
				size="sm"
				type="submit"
				class="border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
			>
				Save limits
			</Button>
			<Button
				variant="outline"
				size="sm"
				type="submit"
				formaction="?/reset"
				class="border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/60 transition hover:bg-white/10"
			>
				Reset to defaults
			</Button>
		</div>
	</form></Card.Content></Card.Root>
</div>
