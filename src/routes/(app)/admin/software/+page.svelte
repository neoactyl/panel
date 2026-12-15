<script lang="ts">
	import IconPackage from '@tabler/icons-svelte/icons/package';
	import IconSettings from '@tabler/icons-svelte/icons/settings';
	import IconStack2 from '@tabler/icons-svelte/icons/stack-2';
	import * as Table from '#lib/components/ui/table/index.js';
	import type { SoftwarePolicy } from '#lib/server/catalog/software-policy.ts';
	import type { PageProps } from './$types';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data }: PageProps = $props();

	const limits = (policy: SoftwarePolicy) => {
		const parts: string[] = [];
		const range = (min: number | null, max: number | null, unit: string) => {
			if (min === null && max === null) return null;
			if (min !== null && max !== null) return `${min}-${max}${unit}`;
			if (min !== null) return `${min}${unit} min`;
			return `${max}${unit} max`;
		};

		const cpu = range(policy.minCpu, policy.maxCpu, '%');
		const memory = range(policy.minMemory, policy.maxMemory, ' MB');
		const disk = range(policy.minDisk, policy.maxDisk, ' MB');

		if (cpu) parts.push(`CPU ${cpu}`);
		if (memory) parts.push(`RAM ${memory}`);
		if (disk) parts.push(`Disk ${disk}`);

		return parts.length ? parts.join(' / ') : 'No resource limits';
	};
</script>

<svelte:head>
	<title>Software - {data.branding.name}</title>
</svelte:head>

<div class="space-y-5">
	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
		<div class="flex items-center gap-2">
			<IconStack2 class="h-4 w-4 text-white/30" />
			<div>
				<h2 class="text-sm font-bold text-white">Nests</h2>
				<p class="text-xs text-white/40">
					Control which nests users can deploy from and the resource limits applied to their eggs.
				</p>
			</div>
		</div>

		{#if data.catalogError}
			<NoticeBanner tone="error" class="mt-4">
				{data.catalogError}
			</NoticeBanner>
		{/if}

		{#if data.groups.length === 0}
			<p class="mt-4 border border-dashed border-white/10 px-3 py-6 text-center text-xs text-white/35">
				No nests were returned by the panel.
			</p>
		{:else}
			<div class="mt-4 grid gap-3 sm:grid-cols-2">
				{#each data.groups as group (group.id)}
					<div class="border border-white/10 bg-[#121212] p-4">
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<p class="truncate text-sm font-semibold text-white">{group.name}</p>
								<p class="mt-0.5 line-clamp-2 text-xs text-white/40">
									{group.description || 'No description'}
								</p>
							</div>
							<Badge variant={group.policy.visible ? 'success' : 'default'} class="shrink-0">
								{group.policy.visible ? 'Visible' : 'Hidden'}
							</Badge>
						</div>
						<p class="mt-3 text-[11px] text-white/40">{group.eggCount} eggs</p>
						<p class="mt-1 text-[11px] text-white/30">{limits(group.policy)}</p>
						<a
							href="/admin/software/{group.id}"
							class="mt-3 inline-flex items-center gap-1 border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-semibold text-white/70 transition hover:bg-white/10"
						>
							<IconSettings class="h-3 w-3" />
							Configure nest
						</a>
					</div>
				{/each}
			</div>
		{/if}
	</Card.Content></Card.Root>

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
		<div class="flex items-center gap-2">
			<IconPackage class="h-4 w-4 text-white/30" />
			<div>
				<h2 class="text-sm font-bold text-white">Eggs</h2>
				<p class="text-xs text-white/40">
					Egg settings override nest settings. Users only see visible eggs that belong to visible nests.
				</p>
			</div>
		</div>

		{#if data.eggs.length === 0}
			<p class="mt-4 border border-dashed border-white/10 px-3 py-6 text-center text-xs text-white/35">
				No eggs were returned by the panel.
			</p>
		{:else}
			<div class="mt-4 border border-white/10">
				<Table.Root class="w-full min-w-[720px] text-left text-sm">
					<Table.Header>
						<Table.Row class="border-b border-white/10 text-[10px] tracking-widest text-white/40 uppercase hover:bg-transparent">
							<Table.Head class="px-3 py-2 font-semibold">Egg</Table.Head>
							<Table.Head class="px-3 py-2 font-semibold">Nest</Table.Head>
							<Table.Head class="px-3 py-2 font-semibold">Limits</Table.Head>
							<Table.Head class="px-3 py-2 font-semibold">Variables</Table.Head>
							<Table.Head class="px-3 py-2 font-semibold">Status</Table.Head>
							<Table.Head class="px-3 py-2 text-right font-semibold">Actions</Table.Head>
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each data.eggs as egg (egg.id)}
							<Table.Row class="border-b border-white/5 last:border-0">
								<Table.Cell class="px-3 py-2">
									<p class="font-semibold text-white">{egg.name}</p>
									<p class="line-clamp-1 text-xs text-white/40">
										{egg.description || 'No description'}
									</p>
								</Table.Cell>
								<Table.Cell class="px-3 py-2 text-xs text-white/60">{egg.groupName}</Table.Cell>
								<Table.Cell class="px-3 py-2 text-[11px] text-white/50">{limits(egg.policy)}</Table.Cell>
								<Table.Cell class="px-3 py-2 text-xs text-white/60">
									{egg.policy.editableVariables.length} editable
								</Table.Cell>
								<Table.Cell class="px-3 py-2">
									<Badge variant={egg.policy.visible ? 'success' : 'default'}>
										{egg.policy.visible ? 'Visible' : 'Hidden'}
									</Badge>
								</Table.Cell>
								<Table.Cell class="px-3 py-2">
									<div class="flex justify-end">
										<a
											href="/admin/software/{egg.groupId}/{egg.id}"
											class="flex items-center gap-1 border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-semibold text-white/70 transition hover:bg-white/10"
										>
											<IconSettings class="h-3 w-3" />
											Configure
										</a>
									</div>
								</Table.Cell>
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</div>
		{/if}
	</Card.Content></Card.Root>
</div>
