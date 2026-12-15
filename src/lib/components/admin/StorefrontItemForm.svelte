<script lang="ts">
	import { untrack } from 'svelte';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import IconArrowLeft from '@tabler/icons-svelte/icons/arrow-left';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
	import type { SuperForm } from 'sveltekit-superforms';
	import type { StorefrontItemFields } from '#lib/schemas.ts';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let {
    nodes,
    groups,
    software,
    catalogError = '',
    sf,
    isEditing = false
	}: {
    nodes: { id: string; name: string }[];
    groups: { id: number; name: string }[];
    software: { id: number; name: string; groupId: number }[];
    catalogError?: string;
    sf: SuperForm<StorefrontItemFields>;
    isEditing?: boolean;
	} = $props();

	const { form: fields, enhance, message, submitting } = untrack(() => sf);

	const availableSoftware = $derived(
		$fields.softwareGroup
			? software.filter((egg) => egg.groupId === Number($fields.softwareGroup))
			: software
	);
</script>

<div class="space-y-5">
	<a
		href="/admin/storefront"
		class="inline-flex items-center gap-2 text-xs font-semibold text-white/50 transition hover:text-white"
	>
		<IconArrowLeft class="h-3.5 w-3.5" />
		Back to storefront
	</a>

	{#if catalogError}
		<NoticeBanner tone="error">{catalogError}</NoticeBanner>
	{/if}

	{#if $message && typeof $message !== 'string'}
		<NoticeBanner tone={$message.status === 'error' ? 'error' : 'success'}>
			{$message.text}
		</NoticeBanner>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
	<form method="POST" action="?/save" use:enhance>
		<div class="flex items-center gap-2">
			<IconPlus class="h-4 w-4 text-white/30" />
			<h2 class="text-sm font-bold text-white">
				{isEditing ? `Edit ${$fields.name}` : 'New storefront item'}
			</h2>
		</div>

		<div class="mt-4 grid gap-4 sm:grid-cols-2">
			<div class="block">
				<Label class="text-white/40">Name</Label>
				<Input name="name" bind:value={$fields.name} required maxlength={80} class="mt-1" />
			</div>
			<div class="block">
				<Label class="text-white/40">Icon</Label>
				<Input name="icon" bind:value={$fields.icon} maxlength={50} class="mt-1" />
			</div>
		</div>

		<div class="mt-4 block">
			<Label class="text-white/40">Description</Label>
			<Textarea name="description" bind:value={$fields.description} rows={2} maxlength={500} class="mt-1 resize-y"/>
		</div>

		<div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<div class="block">
				<Label class="text-white/40">Kind</Label>
				<Select bind:value={$fields.kind} name="kind" class="mt-1">
					<option value="server">Full server</option>
					<option value="resource">Resource upgrade</option>
				</Select>
			</div>
			<div class="block">
				<Label class="text-white/40">Price</Label>
				<Input name="price" type="number" min={0} bind:value={$fields.price} class="mt-1" />
			</div>
			{#if $fields.kind === 'server'}
				<div class="block">
					<Label class="text-white/40">
						Renewal price
					</Label>
					<Input
						name="renewalPrice"
						type="number"
						min={0}
						bind:value={$fields.renewalPrice}
						class="mt-1"
					/>
				</div>
			{/if}
			{#if $fields.kind === 'server'}
				<div class="block">
					<Label class="text-white/40">Renewal interval (days)</Label>
					<Input
						name="durationDays"
						type="number"
						min={1}
						bind:value={$fields.durationDays}
						class="mt-1"
					/>
				</div>
			{/if}
		</div>

		<div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<div class="block">
				<Label class="text-white/40">
					{$fields.kind === 'resource' ? 'CPU added' : 'CPU %'}
				</Label>
				<Input
					name="cpu"
					type="number"
					min={$fields.kind === 'resource' ? 0 : 1}
					required
					bind:value={$fields.cpu}
					class="mt-1"
				/>
			</div>
			<div class="block">
				<Label class="text-white/40">
					{$fields.kind === 'resource' ? 'Memory added MB' : 'Memory MB'}
				</Label>
				<Input
					name="memory"
					type="number"
					min={$fields.kind === 'resource' ? 0 : 1}
					required
					bind:value={$fields.memory}
					class="mt-1"
				/>
			</div>
			<div class="block">
				<Label class="text-white/40">
					{$fields.kind === 'resource' ? 'Disk added MB' : 'Disk MB'}
				</Label>
				<Input
					name="disk"
					type="number"
					min={$fields.kind === 'resource' ? 0 : 1}
					required
					bind:value={$fields.disk}
					class="mt-1"
				/>
			</div>
			<div class="block">
				<Label class="text-white/40">Sort order</Label>
				<Input name="sortOrder" type="number" min={0} bind:value={$fields.sortOrder} class="mt-1" />
			</div>
		</div>

		{#if $fields.kind === 'server'}
			<div class="mt-4 grid gap-4 sm:grid-cols-3">
				<div class="block">
					<Label class="text-white/40">Node</Label>
					<Select name="node" bind:value={$fields.node} class="mt-1">
						<option value="">First available</option>
						{#each nodes as node (node.id)}
							<option value={node.id}>{node.name}</option>
						{/each}
					</Select>
				</div>
				<div class="block">
					<Label class="text-white/40">Nest</Label>
					<Select name="softwareGroup" bind:value={$fields.softwareGroup} class="mt-1">
						<option value="">First available</option>
						{#each groups as group (group.id)}
							<option value={String(group.id)}>{group.name}</option>
						{/each}
					</Select>
				</div>
				<div class="block">
					<Label class="text-white/40">Egg</Label>
					<Select name="software" bind:value={$fields.software} class="mt-1">
						<option value="">First available</option>
						{#each availableSoftware as egg (egg.id)}
							<option value={String(egg.id)}>{egg.name}</option>
						{/each}
					</Select>
				</div>
			</div>
		{/if}

		<div class="mt-4 grid gap-4 sm:grid-cols-2">
			<div class="block">
				<Label class="text-white/40">After claim</Label>
				<Select name="successMode" bind:value={$fields.successMode} class="mt-1">
					<option value="console">Open the server console</option>
					<option value="redirect">Redirect to a URL</option>
					<option value="message">Show a success message</option>
				</Select>
			</div>
			<div class="block">
				<Label class="text-white/40">Redirect URL</Label>
				<Input
					name="successUrl"
					bind:value={$fields.successUrl}
					placeholder={'/server/{serverId}'}
					maxlength={500}
					class="mt-1"
				/>
			</div>
		</div>

		<div class="mt-4 block">
			<Label class="text-white/40">Success message</Label>
			<Textarea name="successMessage" bind:value={$fields.successMessage} rows={2} maxlength={500} class="mt-1 resize-y"/>
		</div>

		<div class="mt-4 flex flex-wrap gap-5">
			<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
				<Checkbox name="enabled" bind:checked={$fields.enabled} />
				Enabled
			</Label>
			<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
				<Checkbox name="oncePerUser" bind:checked={$fields.oncePerUser} />
				Once per user
			</Label>
			<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
				<Checkbox name="stackable" bind:checked={$fields.stackable} />
				Stackable
			</Label>
			{#if $fields.kind === 'server'}
				<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
					<Checkbox name="renewable" bind:checked={$fields.renewable} />
					Renewable
				</Label>
				<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
					<Checkbox name="removable" bind:checked={$fields.removable} />
					Removable
				</Label>
			{/if}
		</div>

		<div class="mt-5 flex flex-wrap gap-2">
			<Button
				type="submit"
				disabled={$submitting}
			>
				{isEditing ? 'Save item' : 'Create item'}
			</Button>
			<a
				href="/admin/storefront"
				class="border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/60 transition hover:bg-white/10"
			>
				Cancel
			</a>
		</div>
	</form></Card.Content></Card.Root>
</div>
