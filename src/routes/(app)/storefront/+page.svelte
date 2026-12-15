<script lang="ts">
	import { enhance } from '$app/forms';
	import { formatMegabytes } from '#lib/format.ts';
	import IconShoppingBag from '@tabler/icons-svelte/icons/shopping-bag';
	import IconServer from '@tabler/icons-svelte/icons/server';
	import IconLock from '@tabler/icons-svelte/icons/lock';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';

	let { data, form }: PageProps = $props();

	const credits = (amount: number) => `${amount.toLocaleString()} ${data.renewal.currency}`;
</script>

<svelte:head>
	<title>Storefront - {data.branding.name}</title>
</svelte:head>

<div class="space-y-5">
	<div class="flex items-start justify-between gap-4">
		<div>
			<p class="text-[10px] font-semibold tracking-[0.2em] text-indigo-300 uppercase">Storefront</p>
			<h1 class="mt-1 text-xl font-extrabold tracking-tight text-white">Servers & upgrades</h1>
			<p class="mt-1 text-sm text-white/45">Buy a server or expand your resource quota with credits.</p>
		</div>
		<div class="flex h-10 w-10 items-center justify-center border border-white/10 bg-white/5">
			<IconShoppingBag class="h-5 w-5 text-white/40" />
		</div>
	</div>

	{#if form?.error}
		<NoticeBanner tone="error">{form.error}</NoticeBanner>
	{/if}
	{#if form && 'success' in form}
		<NoticeBanner tone="success">
			{form.success}
			{#if form.serverId}
				<a href="/server/{form.serverId}" class="ml-2 font-semibold underline">Open server</a>
			{/if}
		</NoticeBanner>
	{/if}

	{#if !data.available}
		<NoticeBanner tone="warning" class="flex items-center gap-3 px-4 py-3">
			<IconLock class="h-4 w-4 shrink-0" />
			<span>
				Link your panel account before claiming servers.
				<a href="/settings" class="font-semibold underline">Go to settings</a>
			</span>
		</NoticeBanner>
	{/if}

	{#if data.quota && data.used && data.remaining}
		<Card.Root class="border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="px-4 py-3 text-sm text-white/60">
				Your allocation: {data.used.cpu} / {data.quota.cpu}% CPU -
				{formatMegabytes(data.used.memory)} / {formatMegabytes(data.quota.memory)} memory -
				{formatMegabytes(data.used.disk)} / {formatMegabytes(data.quota.disk)} disk
				<p class="mt-1 text-xs text-white/35">
					Remaining: {data.remaining.cpu}% CPU - {formatMegabytes(data.remaining.memory)} memory -
					{formatMegabytes(data.remaining.disk)} disk
				</p>
			</Card.Content>
		</Card.Root>
	{/if}

	{#if data.items.length === 0}
		<Card.Root class="border border-dashed border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="px-4 py-12 text-center">
				<IconShoppingBag class="mx-auto h-6 w-6 text-white/20" />
				<p class="mt-2 text-sm text-white/40">No storefront items are available right now.</p>
			</Card.Content>
		</Card.Root>
	{:else}
		<div class="grid gap-3 sm:grid-cols-2">
			{#each data.items as item (item.id)}
				<Card.Root class="flex flex-col border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
					<Card.Content class="flex flex-1 flex-col p-5">
						<div class="flex items-start justify-between gap-3">
							<div>
								<p class="text-[10px] font-semibold tracking-widest text-indigo-300/70 uppercase">
									{item.kind === 'resource' ? 'Resource upgrade' : 'Full server'}
								</p>
								<h2 class="mt-1 text-sm font-bold text-white">{item.name}</h2>
								<p class="mt-1 text-xs text-white/40">
									{item.description ||
										(item.kind === 'resource'
											? 'Added to your resource quota. Allocate it from the server settings.'
											: 'Provisioned instantly.')}
								</p>
							</div>
							<IconServer class="h-4 w-4 shrink-0 text-white/25" />
						</div>

						<div class="mt-4 grid grid-cols-3 gap-2 text-center">
							<div class="border border-white/5 bg-[#121212] px-2 py-2">
								<p class="text-[9px] tracking-widest text-white/30 uppercase">CPU</p>
								<p class="mt-0.5 text-xs font-semibold text-white">
									{item.kind === 'resource' ? '+' : ''}{item.cpu}%
								</p>
							</div>
							<div class="border border-white/5 bg-[#121212] px-2 py-2">
								<p class="text-[9px] tracking-widest text-white/30 uppercase">RAM</p>
								<p class="mt-0.5 text-xs font-semibold text-white">
									{item.kind === 'resource' ? '+' : ''}{formatMegabytes(item.memory)}
								</p>
							</div>
							<div class="border border-white/5 bg-[#121212] px-2 py-2">
								<p class="text-[9px] tracking-widest text-white/30 uppercase">Disk</p>
								<p class="mt-0.5 text-xs font-semibold text-white">
									{item.kind === 'resource' ? '+' : ''}{formatMegabytes(item.disk)}
								</p>
							</div>
						</div>

						{#if data.renewal.enabled}
							<div class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/45">
								<span class="font-semibold text-white">
									{item.price > 0 ? credits(item.price) : 'Free'}
								</span>
								{#if item.kind === 'server' && item.renewalPrice > 0}
									<span>+{credits(item.renewalPrice)} per renewal</span>
								{/if}
								{#if item.kind === 'server'}
									<span>{item.durationDays} day cycle</span>
								{/if}
							</div>
						{/if}

						<div class="mt-4 flex-1"></div>

						{#if item.claimed}
							<p
								class="border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-center text-xs font-semibold text-emerald-300"
							>
								Already claimed
							</p>
						{:else}
							<form method="POST" action="?/claim" use:enhance class="space-y-2">
								<Input type="hidden" name="itemId" value={item.id} />
								<Button
									type="submit"
									variant="outline"
									size="sm"
									disabled={!data.available || (item.kind === 'server' && !data.canCreate)}
									class="w-full border-indigo-500/40 bg-indigo-500/10 px-3 text-sm text-indigo-200 normal-case tracking-normal hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-40"
								>
									{item.kind === 'resource' ? 'Buy resource quota' : 'Buy server'}
								</Button>
							</form>
						{/if}
					</Card.Content>
				</Card.Root>
			{/each}
		</div>
	{/if}
</div>
