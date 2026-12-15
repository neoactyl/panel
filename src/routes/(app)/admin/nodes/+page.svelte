<script lang="ts">
	import IconServer from '@tabler/icons-svelte/icons/server';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data, form }: PageProps = $props();

	type NodeCountryFlags = { allow: string[]; block: string[] };

	const countryOverrides = $derived(
		(data.countryOverrides ?? {}) as Record<string, NodeCountryFlags>
	);

	const splitList = (value: string) =>
		value
			.split(',')
			.map((entry) => entry.trim())
			.filter(Boolean);

	const toCountriesJson = (allow: string, block: string) =>
		JSON.stringify({
			allow: splitList(allow),
			block: splitList(block)
		});

	const nodeCountry = (nodeId: string) => {
		const override = countryOverrides[nodeId];
		return (
			countryDrafts[nodeId] ?? {
				allow: override?.allow.join(',') ?? '',
				block: override?.block.join(',') ?? ''
			}
		);
	};

	const countryDrafts = $state<Record<string, { allow: string; block: string }>>({});
</script>

<svelte:head>
	<title>Nodes - {data.branding.name}</title>
</svelte:head>

<div class="space-y-4">
	{#if data.panic}
		<NoticeBanner tone="warning" class="flex items-center gap-2">
			<IconAlertTriangle class="h-4 w-4" />
			{data.panic}
		</NoticeBanner>
	{/if}

	{#if form?.message || form?.success}
		<NoticeBanner tone={form?.message ? 'error' : 'success'}>
			{form?.message ?? form?.success}
		</NoticeBanner>
	{/if}

	<p class="text-xs text-white/40">
		Manage nodes reported by the <span class="font-mono text-white/60">{data.adapter}</span> adapter:
		visibility, capacity, and country flags.
	</p>

	{#if data.nodes.length === 0}
		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="flex flex-col items-center gap-3 py-16 text-center">
			<IconServer class="h-8 w-8 text-white/20" />
			<p class="text-sm text-white/50">No nodes were returned.</p>
		</Card.Content></Card.Root>
	{:else}
		<div class="flex flex-col gap-3">
			{#each data.nodes as node (node.id)}
				{@const country = nodeCountry(node.id)}
				<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-4">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="flex min-w-0 items-start gap-3">
							<div class="flex h-9 w-9 shrink-0 items-center justify-center border border-white/10 bg-white/5">
								<IconServer class="h-4 w-4 text-white/50" />
							</div>
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<p class="truncate text-sm font-bold text-white">{node.name}</p>
									<Badge variant={node.available ? 'success' : 'warning'}>
										{node.available ? 'Available' : (node.reason ?? 'Unavailable')}
								</Badge>
								</div>
								<p class="mt-1 font-mono text-[10px] text-white/35">{node.id}</p>
							</div>
						</div>
						<div class="flex items-center gap-2">
							<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
								<Input type="checkbox" name="deploymentEnabled" value="true" checked={node.deploymentEnabled ?? true} class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0" />
								<span>Deploy</span>
							</Label>
							<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
								<Input type="checkbox" name="maintenanceEnabled" value="true" checked={node.maintenanceEnabled ?? false} class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0" />
								<span>Maintenance</span>
							</Label>
						</div>
					</div>

					<div class="mt-4 grid gap-3 sm:grid-cols-4">
						<div class="border border-white/5 bg-[#121212] px-3 py-2">
							<p class="text-[10px] tracking-wider text-white/35 uppercase">Memory</p>
							<p class="mt-0.5 font-mono text-xs text-white/70">
								{Math.round(node.memory.allocated)}/{Math.round(node.memory.limit)} MB
							</p>
						</div>
						<div class="border border-white/5 bg-[#121212] px-3 py-2">
							<p class="text-[10px] tracking-wider text-white/35 uppercase">Disk</p>
							<p class="mt-0.5 font-mono text-xs text-white/70">
								{Math.round(node.disk.allocated)}/{Math.round(node.disk.limit)} MB
							</p>
						</div>
						<div class="border border-white/5 bg-[#121212] px-3 py-2">
							<p class="text-[10px] tracking-wider text-white/35 uppercase">Servers</p>
							<p class="mt-0.5 font-mono text-xs text-white/70">{node.servers}</p>
						</div>
						<div class="border border-white/5 bg-[#121212] px-3 py-2">
							<p class="text-[10px] tracking-wider text-white/35 uppercase">Allocations</p>
							<p class="mt-0.5 font-mono text-xs text-white/70">{node.allocations}</p>
						</div>
					</div>

					<form
						method="POST"
						action="?/updateNode"
						use:enhance
						class="mt-4 grid gap-3 border border-white/10 bg-[#121212] p-4 sm:grid-cols-4"
					>
						<Input type="hidden" name="nodeId" value={node.id} />
						<div class="block">
							<Label class="text-white/35">Deploy enabled</Label>
							<Input type="checkbox" name="deploymentEnabled" value="true" checked={node.deploymentEnabled ?? true} class="mt-2 h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0" />
						</div>
						<div class="block">
							<Label class="text-white/35">Maintenance enabled</Label>
							<Input type="checkbox" name="maintenanceEnabled" value="true" checked={node.maintenanceEnabled ?? false} class="mt-2 h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0" />
						</div>
						<div class="block">
							<Label class="text-white/35">Memory limit (MB)</Label>
							<Input name="memory" type="number" min={1} step={1} defaultValue={node.memory.limit} class="mt-1" />
						</div>
						<div class="block">
							<Label class="text-white/35">Disk limit (MB)</Label>
							<Input name="disk" type="number" min={1} step={1} defaultValue={node.disk.limit} class="mt-1" />
						</div>
						<div class="block">
							<Label class="text-white/35">Max concurrent hosts</Label>
							<Input name="allocations" type="number" min={0} step={1} defaultValue={node.allocations > 0 ? node.allocations : 10} class="mt-1" />
						</div>
						<div class="flex items-end">
							<Button
								variant="outline"
								size="sm"
								type="submit"
								class="border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
							>
								Update node
							</Button>
						</div>
					</form>

					<form
						method="POST"
						action="?/setNodeCountries"
						class="mt-4 grid gap-2 border border-white/10 bg-[#121212] p-4"
					>
						<Input type="hidden" name="nodeId" value={node.id} />
						<Input type="hidden" name="countries" value={toCountriesJson(country.allow, country.block)} />
						<div class="flex flex-wrap items-end gap-2">
							<div class="block">
								<Label class="text-white/35">Allow countries (comma separated)</Label>
								<Input
									name="allow"
									value={country.allow}
									placeholder="us, eu, jp"
									class="mt-1 min-w-56"
								/>
							</div>
							<div class="block">
								<Label class="text-white/35">Block countries (comma separated)</Label>
								<Input
									name="block"
									value={country.block}
									placeholder="kp, ir"
									class="mt-1 min-w-56"
								/>
							</div>
							<Button
								variant="outline"
								size="sm"
								type="submit"
								class="border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
							>
								Save country flags
							</Button>
						</div>
					</form>
				</Card.Content></Card.Root>
			{/each}
		</div>
	{/if}
</div>
