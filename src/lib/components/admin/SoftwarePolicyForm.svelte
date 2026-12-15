<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import IconArrowLeft from '@tabler/icons-svelte/icons/arrow-left';
	import type { SuperForm } from 'sveltekit-superforms';
	import type { SoftwarePolicyFields } from '#lib/schemas.ts';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let {
		title,
		description,
		cancelHref = '/admin/software',
		submitLabel = 'Save settings',
		sf,
		children
	}: {
		title: string;
		description: string;
		cancelHref?: string;
		submitLabel?: string;
		sf: SuperForm<SoftwarePolicyFields>;
		children?: Snippet;
	} = $props();

	const { form: fields, enhance, errors, message, submitting } = untrack(() => sf);
</script>

<div class="space-y-5">
	<a
		href={cancelHref}
		class="inline-flex items-center gap-2 text-xs font-semibold text-white/50 transition hover:text-white"
	>
		<IconArrowLeft class="h-3.5 w-3.5" />
		Back to software
	</a>

	{#if $message && typeof $message !== 'string'}
		<NoticeBanner tone={$message.status === 'error' ? 'error' : 'success'}>
			{$message.text}
		</NoticeBanner>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5">
	<form method="POST" action="?/save" use:enhance>
		<div>
			<h2 class="text-sm font-bold text-white">{title}</h2>
			<p class="mt-1 text-xs text-white/40">{description}</p>
		</div>

		<div class="mt-4 flex flex-wrap gap-5">
			<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
				<Checkbox bind:checked={$fields.visible} />
				Visible to users
			</Label>
		</div>

		<div class="mt-5">
			<p class="text-[10px] font-semibold tracking-widest text-white/40 uppercase">
				Resource limits
			</p>
			<p class="mt-1 text-xs text-white/30">Leave a field blank for no bound.</p>

			<div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<div class="block">
					<Label class="text-white/40">Minimum CPU %</Label>
					<Input name="minCpu" type="number" min={0} bind:value={$fields.minCpu} class="mt-1" />
					{#if $errors.minCpu}
						<span class="mt-1 block text-xs text-red-300">{$errors.minCpu.join(' ')}</span>
					{/if}
				</div>
				<div class="block">
					<Label class="text-white/40">Maximum CPU %</Label>
					<Input name="maxCpu" type="number" min={0} bind:value={$fields.maxCpu} class="mt-1" />
					{#if $errors.maxCpu}
						<span class="mt-1 block text-xs text-red-300">{$errors.maxCpu.join(' ')}</span>
					{/if}
				</div>
				<div class="block">
					<Label class="text-white/40">Minimum RAM MB</Label>
					<Input name="minMemory" type="number" min={0} bind:value={$fields.minMemory} class="mt-1" />
					{#if $errors.minMemory}
						<span class="mt-1 block text-xs text-red-300">{$errors.minMemory.join(' ')}</span>
					{/if}
				</div>
				<div class="block">
					<Label class="text-white/40">Maximum RAM MB</Label>
					<Input name="maxMemory" type="number" min={0} bind:value={$fields.maxMemory} class="mt-1" />
					{#if $errors.maxMemory}
						<span class="mt-1 block text-xs text-red-300">{$errors.maxMemory.join(' ')}</span>
					{/if}
				</div>
				<div class="block">
					<Label class="text-white/40">Minimum disk MB</Label>
					<Input name="minDisk" type="number" min={0} bind:value={$fields.minDisk} class="mt-1" />
					{#if $errors.minDisk}
						<span class="mt-1 block text-xs text-red-300">{$errors.minDisk.join(' ')}</span>
					{/if}
				</div>
				<div class="block">
					<Label class="text-white/40">Maximum disk MB</Label>
					<Input name="maxDisk" type="number" min={0} bind:value={$fields.maxDisk} class="mt-1" />
					{#if $errors.maxDisk}
						<span class="mt-1 block text-xs text-red-300">{$errors.maxDisk.join(' ')}</span>
					{/if}
				</div>
			</div>
		</div>

		<div class="mt-5 border-t border-white/10 pt-5">
			<p class="text-[10px] font-semibold tracking-widest text-white/40 uppercase">
				Deployment overrides
			</p>
			<p class="mt-1 text-xs text-white/30">
				Optional. Overrides the egg's Docker image, startup command and environment when the panel
				creates a server.
			</p>

			<div class="mt-3 grid gap-4 sm:grid-cols-2">
				<div class="block">
					<Label class="text-white/40">Docker image</Label>
					<Input
						name="dockerImage"
						bind:value={$fields.dockerImage}
						placeholder="e.g. ghcr.io/pterodactyl/yolks:java_21"
						class="mt-1"
					/>
				</div>
				<div class="block">
					<Label class="text-white/40">Startup command</Label>
					<Input
						name="startupCommand"
						bind:value={$fields.startupCommand}
						placeholder={'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}'}
						class="mt-1"
					/>
				</div>
			</div>

			<div class="mt-4 block">
				<Label class="text-white/40">
					Default environment
				</Label>
				<Textarea
					name="environment"
					rows={5}
					bind:value={$fields.environment}
					placeholder="SERVER_JARFILE=server.jar&#10;MC_VERSION=latest"
					class="mt-1 font-mono text-xs"
				/>
				<span class="mt-1 block text-[10px] text-white/30">
					One KEY=value per line. Inline comments (#) and blank lines are ignored.
				</span>
			</div>
		</div>

		{#if children}
			<div class="mt-5 border-t border-white/10 pt-5">
				{@render children()}
			</div>
		{/if}

		<div class="mt-5 flex flex-wrap gap-2">
			<Button
				variant="outline"
				size="sm"
				type="submit"
				disabled={$submitting}
				class="border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-500/20"
			>
				{submitLabel}
			</Button>
			<a
				href={cancelHref}
				class="border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/60 transition hover:bg-white/10"
			>
				Cancel
			</a>
		</div>
	</form></Card.Content></Card.Root>
</div>
