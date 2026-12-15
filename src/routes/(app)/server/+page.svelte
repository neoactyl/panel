<script lang="ts">
	import PageHeader from '#lib/components/app/PageHeader.svelte';
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { enhance } from '$app/forms';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import IconSearch from '@tabler/icons-svelte/icons/search';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
	import IconChevronRight from '@tabler/icons-svelte/icons/chevron-right';
	import IconServer from '@tabler/icons-svelte/icons/server';
	import IconPlayerPlay from '@tabler/icons-svelte/icons/player-play';
	import IconPlayerStop from '@tabler/icons-svelte/icons/player-stop';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconLoader from '@tabler/icons-svelte/icons/loader-2';
	import IconBolt from '@tabler/icons-svelte/icons/bolt';
	import IconDotsVertical from '@tabler/icons-svelte/icons/dots-vertical';
	import IconTerminal2 from '@tabler/icons-svelte/icons/terminal-2';
	import type { PageProps } from './$types';
	import { adapter } from '#lib/adapter/client.ts';
	import type { Server, ServerAction, ServerState } from '#lib/adapter/sdk.ts';
	import { usageColor } from '#lib/client/usage-color.ts';
	import { formatTimeRemaining, getRenewalWindow } from '#lib/renewal-window.ts';
	import { SERVER_STATE_STYLES } from '#lib/adapter/status.ts';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';

	let { data, form }: PageProps = $props();

	let servers = $state<Server[]>(untrack(() => structuredClone(data.servers)));
	let query = $state('');
	let filter = $state<'all' | 'running' | 'offline'>('all');
	let pending = $state<Record<string, ServerState | 'delete' | null>>({});
	let confirming = $state<string | null>(null);
	let menuOpen = $state<string | null>(null);
	let now = $state(Date.now());

	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 30_000);
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') menuOpen = null;
		};

		window.addEventListener('keydown', onKeydown);

		return () => {
			clearInterval(timer);
			window.removeEventListener('keydown', onKeydown);
		};
	});

	const filtered = $derived(
		servers.filter((server) => {
			const matchesQuery =
				!query ||
				server.name.toLowerCase().includes(query.toLowerCase()) ||
				server.node.toLowerCase().includes(query.toLowerCase()) ||
				server.id.toLowerCase().includes(query.toLowerCase());
			const matchesFilter =
				filter === 'all' ||
				(filter === 'running' ? server.state === 'running' : server.state === 'offline');
			return matchesQuery && matchesFilter;
		})
	);

	const counts = $derived({
		total: servers.length,
		running: servers.filter((s) => s.state === 'running').length,
		offline: servers.filter((s) => s.state === 'offline').length
	});

	const billingByServer = $derived(
		new Map(data.billings.map((billing) => [billing.serverId, billing]))
	);
	const creditAmount = (amount: number) =>
		`${amount.toLocaleString()} ${data.renewal.currency}`;
	const renewalsDue = $derived(
		data.billings
			.filter((billing) => billing.status !== 'deleted' && billing.renewalPrice > 0)
			.map((billing) => ({
				billing,
				server: servers.find((server) => server.id === billing.serverId)
			}))
			.filter((entry) => getRenewalWindow(entry.billing, now).canRenew)
	);

	const resources = (server: Server) => [
		{ label: 'CPU', used: server.cpu.used, limit: server.cpu.limit, unit: '%' },
		{
			label: 'Memory',
			used: server.memory.used / 1024,
			limit: server.memory.limit / 1024,
			unit: 'GB'
		},
		{
			label: 'Disk',
			used: server.disk.used / 1024,
			limit: server.disk.limit / 1024,
			unit: 'GB'
		}
	];

	const pct = (used: number, limit: number) => (limit ? Math.min(100, (used / limit) * 100) : 0);

	const power = async (server: Server, action: ServerAction) => {
		if (pending[server.id]) return;
		const transitional: ServerState =
			action === 'start' || action === 'restart' ? 'starting' : 'stopping';
		pending = { ...pending, [server.id]: transitional };

		try {
			if (action === 'start') await adapter.startServer(server.id);
			else if (action === 'stop') await adapter.stopServer(server.id);
			else if (action === 'restart') await adapter.restartServer(server.id);
			else await adapter.killServer(server.id);

			servers = await adapter.getServers();
		} finally {
			const rest = { ...pending };
			delete rest[server.id];
			pending = rest;
		}
	};

	const remove = async (id: string) => {
		await adapter.deleteServer(id);
		servers = servers.filter((s) => s.id !== id);
		confirming = null;
	};


</script>

<svelte:head>
	<title>Servers - {data.branding.name}</title>
</svelte:head>

<div in:fly={{ y: 16, duration: 350, easing: cubicOut }} class="mx-auto max-w-4xl">
	<header class="mb-6">
		<PageHeader
			title="Servers"
			description={`${counts.total} total · ${counts.running} running · ${counts.offline} offline`}
		>
		{#if data.allowCreate}
			<Button
				href="/server/create"
				variant="outline"
				size="sm"
				class="gap-2 border-white/10 bg-white/5 text-sm text-white normal-case tracking-normal hover:bg-white/10 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
			>
				<IconPlus class="h-4 w-4" />
				New server
			</Button>
		{/if}
		</PageHeader>
	</header>

	{#if renewalsDue.length > 0}
		<NoticeBanner tone="warning" class="mb-4 p-4">
			<p class="text-sm font-semibold text-amber-200">
				{renewalsDue.length}
				{renewalsDue.length === 1 ? 'server needs' : 'servers need'} renewal.
			</p>
			<div class="mt-3 flex flex-col gap-2">
				{#each renewalsDue as entry (entry.billing.serverId)}
					<form method="POST" action="?/renew" use:enhance class="flex flex-wrap items-center gap-3">
						<Input type="hidden" name="serverId" value={entry.billing.serverId} />
						<span class="min-w-0 flex-1 truncate text-xs text-amber-100/80">
							{entry.server?.name ?? entry.billing.serverId} · due
							{new Date(entry.billing.nextRenewalAt).toLocaleDateString()}
						</span>
						<Button
							type="submit"
							variant="outline"
							size="xs"
							class="border-amber-500/40 bg-amber-500/10 text-amber-100 normal-case tracking-normal hover:bg-amber-500/20"
						>
							Renew · {creditAmount(entry.billing.renewalPrice)}
						</Button>
					</form>
				{/each}
			</div>
		</NoticeBanner>
	{/if}

	{#if form?.error || form?.success}
		<NoticeBanner tone={form?.error ? 'error' : 'success'} class="mb-2">{form?.error ?? form?.success}</NoticeBanner>
	{/if}

	<div class="mb-2 flex flex-wrap items-center gap-3">
		<div class="relative flex-1 min-w-56">
			<IconSearch class="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-white/40" />
			<Input
				bind:value={query}
				placeholder="Search by name, node or UUID"
				class="bg-[#1a1a1a] pr-3 pl-9 placeholder:text-white/30"
			/>
		</div>
		<div class="flex border border-white/10">
			{#each [['all', 'All'], ['running', 'Running'], ['offline', 'Offline']] as [value, label] (value)}
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => (filter = value as 'all' | 'running' | 'offline')}
					class="h-8 px-3 tracking-wider hover:bg-transparent {filter === value
						? 'bg-white/10 text-white'
						: 'text-white/50 hover:bg-white/5 hover:text-white'}"
				>
					{label}
				</Button>
			{/each}
		</div>
	</div>

	{#if filtered.length === 0}
		<Card.Root class="border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="flex flex-col items-center gap-3 py-16 text-center">
			<IconServer class="h-8 w-8 text-white/20" />
			<p class="text-sm text-white/50">No servers match your filters.</p>
		</Card.Content></Card.Root>
	{:else}
		<div class="flex flex-col gap-3">
			{#each filtered as server, index (server.id)}
				<div
					in:fly={{ y: 12, duration: 300, delay: 60 + Math.min(index, 8) * 50, easing: cubicOut }}
					role="link"
					tabindex="0"
					aria-label="Open {server.name}"
					onclick={(event) => {
						if (event.target instanceof Element && event.target.closest('button, a')) return;
						goto(`/server/${server.id}/console`);
					}}
					onkeydown={(event) => {
						if (event.target !== event.currentTarget) return;
						if (event.key !== 'Enter' && event.key !== ' ') return;
						event.preventDefault();
						goto(`/server/${server.id}/console`);
					}}
					class="cursor-pointer border border-white/10 bg-[#1a1a1a] p-5 transition duration-150 hover:border-white/20 focus:outline-none focus:ring-1 focus:ring-indigo-500"
				>
					<div class="flex flex-wrap items-start justify-between gap-4">
						<div class="flex min-w-0 items-start gap-4">
							<div class="flex h-10 w-10 shrink-0 items-center justify-center border border-white/10 bg-white/5">
								<IconServer class="h-5 w-5 text-white/60" />
							</div>
							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<a
										href="/server/{server.id}/console"
										class="group/link flex min-w-0 items-center gap-1.5 text-sm font-bold text-white transition hover:text-indigo-300"
									>
										<span class="truncate">{server.name}</span>
										<IconChevronRight
											class="h-3.5 w-3.5 shrink-0 text-white/30 transition group-hover/link:translate-x-0.5 group-hover/link:text-indigo-300"
										/>
									</a>
									<Badge class="font-sans font-semibold {SERVER_STATE_STYLES[server.state]}">
										{server.state}
									</Badge>
								</div>
								<p class="mt-1 text-xs text-white/50">{server.description}</p>
								<p class="mt-1 font-mono text-[11px] text-white/30">
									{server.id} · {server.node}
								</p>
							</div>
						</div>

						<div class="hidden items-center gap-2 md:flex">
							{#each server.actions as action (action)}
								<Button
									type="button"
									variant="outline"
									size="xs"
									onclick={() => power(server, action)}
									disabled={!!pending[server.id]}
									class="gap-2 normal-case tracking-normal {action === 'start'
										? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
										: action === 'kill'
											? 'border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
											: 'border-white/10 bg-white/5 text-white/80 hover:bg-white/10'}"
								>
									{#if pending[server.id]}
										<IconLoader class="h-3.5 w-3.5 animate-spin" />
									{:else if action === 'start'}
										<IconPlayerPlay class="h-3.5 w-3.5" />
									{:else if action === 'stop'}
										<IconPlayerStop class="h-3.5 w-3.5" />
									{:else if action === 'restart'}
										<IconRefresh class="h-3.5 w-3.5" />
									{:else}
										<IconBolt class="h-3.5 w-3.5" />
									{/if}
									{action.charAt(0).toUpperCase() + action.slice(1)}
								</Button>
							{/each}

							{#if data.renewal.enabled}
								{@const billing = billingByServer.get(server.id)}
								{#if billing && billing.renewalPrice > 0 && billing.status !== 'deleted'}
									{@const renewalWindow = getRenewalWindow(billing, now)}
									<div class="flex flex-col items-end gap-1">
										<span class="text-[10px] text-white/35">
											{billing.status === 'suspended'
												? 'Suspended'
												: `Expires in ${formatTimeRemaining(renewalWindow.remainingMs)}`}
										</span>
										<form
											method="POST"
											action="?/renew"
											use:enhance
											onsubmit={(event) => event.stopPropagation()}
										>
											<Input type="hidden" name="serverId" value={server.id} />
											<Button
												type="submit"
												variant="outline"
												size="xs"
												disabled={!renewalWindow.canRenew}
												title={renewalWindow.canRenew
													? `Renew for ${creditAmount(billing.renewalPrice)}`
													: 'Renewals open during the last 2% of the billing period.'}
												class="border-indigo-500/40 bg-indigo-500/10 text-indigo-200 normal-case tracking-normal hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-40"
											>
												{#if renewalWindow.canRenew}
													Renew · {creditAmount(billing.renewalPrice)}
												{:else}
													Renew · {formatTimeRemaining(renewalWindow.remainingMs)} left
												{/if}
											</Button>
										</form>
									</div>
								{/if}
							{/if}

							{#if confirming === server.id}
								<span class="flex items-center gap-2">
									<Button
										type="button"
										variant="outline"
										size="xs"
										onclick={() => remove(server.id)}
										class="border-red-500/40 bg-red-500/10 text-red-300 normal-case tracking-normal hover:bg-red-500/20"
									>
										Confirm
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="xs"
										onclick={() => (confirming = null)}
										class="px-2 text-white/50 normal-case tracking-normal hover:bg-transparent hover:text-white"
									>
										Cancel
									</Button>
								</span>
							{:else}
								<Button
									type="button"
									variant="outline"
									size="icon-sm"
									onclick={() => (confirming = server.id)}
									aria-label="Delete server"
									class="h-8 w-8 border-white/10 text-white/40 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300"
								>
									<IconTrash class="h-4 w-4" />
								</Button>
							{/if}
						</div>

						<div class="relative flex items-center md:hidden">
							<Button
								type="button"
								variant="outline"
								size="icon-sm"
								aria-label="Server actions"
								aria-expanded={menuOpen === server.id}
								onclick={(event) => {
									event.stopPropagation();
									menuOpen = menuOpen === server.id ? null : server.id;
									confirming = null;
								}}
								class="relative z-50 border-white/10 bg-white/5 text-white/60 hover:bg-white/10 hover:text-white"
							>
								{#if pending[server.id]}
									<IconLoader class="h-4 w-4 animate-spin" />
								{:else}
									<IconDotsVertical class="h-4 w-4" />
								{/if}
							</Button>

							{#if menuOpen === server.id}
								<Button
									type="button"
									variant="ghost"
									size="sm"
									tabindex={-1}
									aria-label="Close server actions"
									class="fixed inset-0 z-40 h-full w-full cursor-default bg-transparent hover:bg-transparent"
									onclick={() => (menuOpen = null)}
								></Button>

								<div
									role="menu"
									tabindex={-1}
									class="absolute top-full right-0 z-50 mt-2 w-60 border border-white/10 bg-[#181818] p-1 shadow-2xl"
									onclick={(event) => event.stopPropagation()}
									onkeydown={(event) => {
										if (event.key === 'Escape') menuOpen = null;
									}}
								>
									<a
										href="/server/{server.id}/console"
										class="flex w-full items-center gap-3 px-3 py-2 text-xs font-semibold text-white/70 transition hover:bg-white/5 hover:text-white"
									>
										<IconTerminal2 class="h-4 w-4 shrink-0 text-white/40" />
										Open console
									</a>

									{#each server.actions as action (action)}
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onclick={() => {
												menuOpen = null;
												power(server, action);
											}}
											disabled={!!pending[server.id]}
											class="h-auto w-full justify-start gap-3 px-3 py-2 text-left text-white/70 normal-case tracking-normal hover:bg-white/5 hover:text-white disabled:opacity-40"
										>
											{#if action === 'start'}
												<IconPlayerPlay class="h-4 w-4 shrink-0 text-emerald-300/70" />
											{:else if action === 'stop'}
												<IconPlayerStop class="h-4 w-4 shrink-0 text-amber-300/70" />
											{:else if action === 'restart'}
												<IconRefresh class="h-4 w-4 shrink-0 text-white/40" />
											{:else}
												<IconBolt class="h-4 w-4 shrink-0 text-red-300/70" />
											{/if}
											{action.charAt(0).toUpperCase() + action.slice(1)}
										</Button>
									{/each}

									{#if data.renewal.enabled}
										{@const billing = billingByServer.get(server.id)}
										{#if billing && billing.renewalPrice > 0 && billing.status !== 'deleted'}
											{@const renewalWindow = getRenewalWindow(billing, now)}
											<form
												method="POST"
												action="?/renew"
												use:enhance={() => {
													menuOpen = null;
													return async ({ update }) => {
														await update();
													};
												}}
												class="mt-1 border-t border-white/10 pt-1"
											>
												<Input type="hidden" name="serverId" value={server.id} />
												<Button
													type="submit"
													variant="ghost"
													size="sm"
													disabled={!renewalWindow.canRenew}
													class="h-auto w-full justify-start gap-3 px-3 py-2 text-left text-indigo-200 normal-case tracking-normal hover:bg-indigo-500/10 disabled:cursor-not-allowed disabled:opacity-40"
												>
													<IconRefresh class="h-4 w-4 shrink-0" />
													<span>
														{#if renewalWindow.canRenew}
															Renew · {creditAmount(billing.renewalPrice)}
														{:else if billing.status === 'suspended'}
															Suspended
														{:else}
															Renew in {formatTimeRemaining(renewalWindow.remainingMs)}
														{/if}
													</span>
												</Button>
											</form>
										{/if}
									{/if}

									<div class="mt-1 border-t border-white/10 pt-1">
										{#if confirming === server.id}
											<Button
												type="button"
												variant="ghost"
												size="sm"
												onclick={() => {
													remove(server.id);
													menuOpen = null;
												}}
												class="h-auto w-full justify-start gap-3 px-3 py-2 text-left text-red-300 normal-case tracking-normal hover:bg-red-500/10"
											>
												<IconTrash class="h-4 w-4 shrink-0" />
												Confirm delete
											</Button>
											<Button
												type="button"
												variant="ghost"
												size="sm"
												onclick={() => (confirming = null)}
												class="h-auto w-full justify-start gap-3 px-3 py-2 text-left text-white/50 normal-case tracking-normal hover:bg-white/5 hover:text-white"
											>
												Cancel
											</Button>
										{:else}
											<Button
												type="button"
												variant="ghost"
												size="sm"
												onclick={() => (confirming = server.id)}
												class="h-auto w-full justify-start gap-3 px-3 py-2 text-left text-red-300/80 normal-case tracking-normal hover:bg-red-500/10 hover:text-red-200"
											>
												<IconTrash class="h-4 w-4 shrink-0" />
												Delete server
											</Button>
										{/if}
									</div>
								</div>
							{/if}
						</div>
					</div>

					<div class="mt-5 grid gap-4 sm:grid-cols-3">
						{#each resources(server) as resource (resource.label)}
							<div>
								<div class="mb-1.5 flex items-center justify-between text-xs">
									<span class="text-white/40">{resource.label}</span>
									<span class="font-mono text-white/60">
										{resource.used.toFixed(resource.unit === '%' ? 0 : 2)} /
										{resource.limit.toFixed(0)}{resource.unit}
									</span>
								</div>
								<div class="h-1 w-full bg-white/5">
									<div
										class="h-full transition-all duration-500"
										style="width: {pct(resource.used, resource.limit)}%; background-color: {usageColor(
											pct(resource.used, resource.limit)
										)}"
									></div>
								</div>
							</div>
						{/each}
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
