<script lang="ts">
	import { enhance } from '$app/forms';
	import IconSpeakerphone from '@tabler/icons-svelte/icons/speakerphone';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Ads - {data.branding.name}</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-xl font-semibold tracking-tight text-white">Ads</h1>
		<p class="mt-1 text-sm text-white/50">
			Manage the ad scripts shown unobtrusively across the panel. Ads do not award credits.
		</p>
	</div>

	{#if form?.error}
		<NoticeBanner tone="error" class="px-4 py-3">
			{form.error}
		</NoticeBanner>
	{/if}
	{#if form?.created || form?.updated || form?.deleted}
		<NoticeBanner tone="success" class="px-4 py-3">
			{form.created ?? form.updated ?? form.deleted}
		</NoticeBanner>
	{/if}

	<section class="space-y-3">
		<div class="flex items-center gap-2">
			<IconSpeakerphone class="size-4 text-white/50" />
			<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">Add an ad</h2>
		</div>

		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-4">
		<form
			method="POST"
			action="?/createAd"
			use:enhance
			class="space-y-3"
		>
			<div>
				<Label class="text-white/40" for="ad-label">Name</Label>
				<Input
					id="ad-label"
					name="label"
					required
					placeholder="Footer banner"
				/>
			</div>

			<div>
				<Label class="text-white/40" for="ad-script">Ad script / HTML</Label>
				<Textarea
					id="ad-script"
					name="script"
					required
					rows={6}
					class="font-mono text-xs"
					placeholder="Paste your ad provider's embed code or HTML here."
				/>
				<p class="mt-1.5 text-[11px] leading-snug text-amber-300/70">
					This code runs in a sandboxed frame. Only paste scripts from a provider you trust.
				</p>
			</div>

			<div class="grid gap-3 sm:grid-cols-3">
				<div>
					<Label class="text-white/40" for="ad-width">Width (px)</Label>
					<Input
						id="ad-width"
						name="width"
						type="number"
						min={120}
						max={600}
						value="300"
					/>
				</div>
				<div>
					<Label class="text-white/40" for="ad-height">Height (px)</Label>
					<Input
						id="ad-height"
						name="height"
						type="number"
						min={40}
						max={250}
						value="100"
					/>
				</div>
				<div>
					<Label class="text-white/40" for="ad-sort">Sort</Label>
					<Input id="ad-sort" name="sortOrder" type="number" value="0" />
				</div>
			</div>

			<Button
				variant="outline"
				size="sm"
				type="submit"
				class="w-full border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
			>
				Create ad
			</Button>
		</form></Card.Content></Card.Root>
	</section>

	<section class="space-y-3">
		<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">Ad slots</h2>

		{#if data.ads.length === 0}
			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="px-4 py-4 text-sm text-white/40">
				No ad scripts yet. Add one above and it will appear across the panel.
			</Card.Content></Card.Root>
		{:else}
			<div class="space-y-3">
				{#each data.ads as ad (ad.id)}
					<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-0">
						<div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
							<div class="min-w-0">
								<div class="truncate text-sm font-semibold text-white">{ad.label}</div>
								<div class="truncate text-xs text-white/40">
									{ad.width}×{ad.height}px · sort {ad.sortOrder}
								</div>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								<form method="POST" action="?/toggleAd" use:enhance>
									<Input type="hidden" name="id" value={ad.id} />
									<Input type="hidden" name="enabled" value={String(!ad.enabled)} />
									<Button
										variant="outline"
										size="xs"
										type="submit"
										class="border px-2 py-1 text-[10px] font-semibold tracking-widest uppercase {ad.enabled
											? 'border-emerald-500/30 text-emerald-300'
											: 'border-white/10 text-white/40'} hover:bg-transparent"
									>
										{ad.enabled ? 'Enabled' : 'Disabled'}
									</Button>
								</form>
								<form method="POST" action="?/deleteAd" use:enhance>
									<Input type="hidden" name="id" value={ad.id} />
									<Button
										variant="outline"
										size="icon-xs"
										type="submit"
										class="border border-red-500/20 p-1.5 text-red-300/70 transition hover:border-red-500/40 hover:text-red-300 hover:bg-transparent"
										aria-label="Delete ad"
									>
										<IconTrash class="size-3.5" />
									</Button>
								</form>
							</div>
						</div>

						<details class="border-t border-white/5">
							<summary
								class="cursor-pointer px-4 py-2 text-[10px] font-semibold tracking-widest text-white/40 uppercase hover:text-white/70"
							>
								Edit ad
							</summary>
							<form method="POST" action="?/updateAd" use:enhance class="space-y-3 px-4 py-4">
								<Input type="hidden" name="id" value={ad.id} />
								<div>
									<Label class="text-white/40" for="edit-label-{ad.id}">Name</Label>
									<Input
										id="edit-label-{ad.id}"
										name="label"
										required
										value={ad.label}
									/>
								</div>
								<div>
									<Label class="text-white/40" for="edit-script-{ad.id}">Ad script / HTML</Label>
									<Textarea
										id="edit-script-{ad.id}"
										name="script"
										required
										rows={6}
										class="font-mono text-xs"
										value={ad.script}
									/>
								</div>
								<div class="grid gap-3 sm:grid-cols-3">
									<div>
										<Label class="text-white/40" for="edit-width-{ad.id}">Width (px)</Label>
										<Input
											id="edit-width-{ad.id}"
											name="width"
											type="number"
											min={120}
											max={600}
											value={ad.width}
										/>
									</div>
									<div>
										<Label class="text-white/40" for="edit-height-{ad.id}">Height (px)</Label>
										<Input
											id="edit-height-{ad.id}"
											name="height"
											type="number"
											min={40}
											max={250}
											value={ad.height}
										/>
									</div>
									<div>
										<Label class="text-white/40" for="edit-sort-{ad.id}">Sort</Label>
										<Input
											id="edit-sort-{ad.id}"
											name="sortOrder"
											type="number"
											value={ad.sortOrder}
										/>
									</div>
								</div>
								<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
									<Input type="checkbox" name="enabled" checked={ad.enabled} class="h-auto w-auto border-0 bg-transparent p-0" />
									Enabled
								</Label>
								<Button
									variant="outline"
									size="sm"
									type="submit"
									class="border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
								>
									Save changes
								</Button>
							</form>
						</details>
					</Card.Content></Card.Root>
				{/each}
			</div>
		{/if}
	</section>
</div>
