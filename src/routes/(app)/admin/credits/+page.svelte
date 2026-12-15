<script lang="ts">
	import IconCreditCard from '@tabler/icons-svelte/icons/credit-card';
	import IconSettings from '@tabler/icons-svelte/icons/settings';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import { formatPrice } from '#lib/format.ts';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>Credit top-ups - {data.settings.creditName}</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div>
			<p class="text-[10px] font-semibold tracking-[0.2em] text-indigo-300 uppercase">Economy</p>
			<h1 class="mt-1 text-xl font-extrabold tracking-tight text-white">Credit top-ups</h1>
			<p class="mt-1 text-sm text-white/45">
				Create the packages users can buy and verify that Stripe is ready to accept payments.
			</p>
		</div>
		<a
			href="/admin/settings"
			class="flex items-center gap-2 border border-white/10 px-3 py-2 text-[10px] font-semibold tracking-widest text-white/60 uppercase transition hover:border-white/20 hover:text-white"
		>
			<IconSettings class="h-3.5 w-3.5" />
			Stripe settings
		</a>
	</div>

	{#if form?.error}
		<NoticeBanner tone="error" class="px-4 py-3">
			{form.error}
		</NoticeBanner>
	{/if}
	{#if form?.success}
		<NoticeBanner tone="success" class="flex items-center gap-2 px-4 py-3">
			<IconCheck class="h-4 w-4" />
			{form.success}
		</NoticeBanner>
	{/if}

	<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="p-4">
				<p class="text-[10px] tracking-widest text-white/40 uppercase">Stripe API</p>
				<p class="mt-1 text-sm font-semibold {data.status.configured ? 'text-emerald-300' : 'text-amber-300'}">
					{data.status.configured ? 'Connected' : 'Not configured'}
				</p>
				<p class="mt-1 text-[10px] text-white/30">
					{data.status.configured
						? `Using ${data.status.secretSource === 'settings' ? 'saved settings' : 'environment variables'}`
						: 'Add a secret key in Settings → Economy'}
				</p>
			</Card.Content>
		</Card.Root>
		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="p-4">
				<p class="text-[10px] tracking-widest text-white/40 uppercase">Webhook</p>
				<p class="mt-1 text-sm font-semibold {data.status.webhookConfigured ? 'text-emerald-300' : 'text-amber-300'}">
					{data.status.webhookConfigured ? 'Ready' : 'Not configured'}
				</p>
				<p class="mt-1 font-mono text-[10px] break-all text-white/30">/api/auth/stripe/webhook</p>
			</Card.Content>
		</Card.Root>
		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="p-4">
				<p class="text-[10px] tracking-widest text-white/40 uppercase">Purchases</p>
				<p class="mt-1 text-sm font-semibold {data.settings.purchasesAllowed ? 'text-emerald-300' : 'text-white/50'}">
					{data.settings.purchasesAllowed ? 'Enabled' : 'Disabled'}
				</p>
				<p class="mt-1 text-[10px] text-white/30">Toggle “Allow credit purchases” in Settings → Economy.</p>
			</Card.Content>
		</Card.Root>
		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="p-4">
				<p class="text-[10px] tracking-widest text-white/40 uppercase">Custom amounts</p>
				<p class="mt-1 text-sm font-semibold text-white/70">
					{data.settings.customEnabled ? 'Allowed' : 'Off'}
				</p>
				<p class="mt-1 text-[10px] text-white/30">
					{formatPrice(data.settings.pricePerCredit, data.settings.currency)} per credit ·
					{data.settings.minCredits.toLocaleString()}–{data.settings.maxCredits.toLocaleString()}
				</p>
			</Card.Content>
		</Card.Root>
	</div>

	{#if !data.status.configured || !data.status.webhookConfigured}
		<NoticeBanner tone="warning" class="flex items-start gap-3 px-4 py-3">
			<IconAlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
			<div class="space-y-1">
				<p class="font-semibold">Stripe is not fully connected.</p>
				<p class="text-amber-200/70">
					Add the secret key and webhook signing secret in Settings → Economy, then create a webhook at <span
						class="font-mono"
					>
						/api/auth/stripe/webhook
					</span>
					for
					<span class="font-mono">checkout.session.completed</span>.
				</p>
			</div>
		</NoticeBanner>
	{/if}

	<section class="space-y-3">
		<div class="flex items-center gap-2">
			<IconCreditCard class="h-4 w-4 text-white/50" />
			<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">Add a package</h2>
		</div>

		<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
			<Card.Content class="p-4 sm:p-5">
				<form method="POST" action="?/create" class="space-y-3">
					<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<div class="sm:col-span-2">
							<Label class="mb-1.5 text-white/40" for="new-label">Package name</Label>
							<Input id="new-label" name="label" required maxlength={80} placeholder="Starter pack" />
						</div>
						<div>
							<Label class="mb-1.5 text-white/40" for="new-credits">Credits</Label>
							<Input id="new-credits" name="credits" type="number" min={1} step={1} required placeholder="1000" />
						</div>
						<div>
							<Label class="mb-1.5 text-white/40" for="new-price">Price ({data.settings.currency.toUpperCase()})</Label>
							<Input id="new-price" name="price" type="number" min="0.50" step="0.01" required placeholder="5.00" />
						</div>
						<div>
							<Label class="mb-1.5 text-white/40" for="new-badge">Badge (optional)</Label>
							<Input id="new-badge" name="badge" maxlength={24} placeholder="Best value" />
						</div>
						<div>
							<Label class="mb-1.5 text-white/40" for="new-order">Sort order</Label>
							<Input id="new-order" name="sortOrder" type="number" step={1} value="0" />
						</div>
					</div>
					<div>
						<Label class="mb-1.5 text-white/40" for="new-description">Description (optional)</Label>
						<Input
							id="new-description"
							name="description"
							maxlength={300}
							placeholder="What this package is best for"
						/>
					</div>
					<div class="flex flex-wrap items-center justify-between gap-3">
						<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
							<Input
								type="checkbox"
								name="enabled"
								checked
								class="accent-indigo-500 h-auto w-auto border-0 bg-transparent p-0"
							/>
							Visible to users
						</Label>
						<Button
							variant="outline"
							size="sm"
							type="submit"
							class="border border-indigo-500/40 bg-indigo-500/10 px-5 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
						>
							Create package
						</Button>
					</div>
				</form>
			</Card.Content>
		</Card.Root>
	</section>

	<section class="space-y-3">
		<div class="flex items-center justify-between gap-3">
			<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">
				Packages ({data.options.length})
			</h2>
			<p class="text-[10px] text-white/30">Every field is editable.</p>
		</div>

		{#if data.options.length === 0}
			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
				<Card.Content class="px-4 py-8 text-center text-sm text-white/40">
					No credit packages yet. Users can still buy a custom amount if that option is enabled.
				</Card.Content>
			</Card.Root>
		{:else}
			<div class="space-y-3">
				{#each data.options as option (option.id)}
					<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
						<Card.Content class="p-0">
							<form method="POST" action="?/update" class="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
								<Input type="hidden" name="id" value={option.id} />

								<div class="sm:col-span-2">
									<Label class="mb-1.5 text-white/40" for="label-{option.id}">Package name</Label>
									<Input id="label-{option.id}" name="label" value={option.label} required maxlength={80} />
								</div>
								<div>
									<Label class="mb-1.5 text-white/40" for="credits-{option.id}">Credits</Label>
									<Input
										id="credits-{option.id}"
										name="credits"
										type="number"
										min={1}
										step={1}
										required
										value={option.credits}
									/>
								</div>
								<div>
									<Label class="mb-1.5 text-white/40" for="price-{option.id}">
										Price ({data.settings.currency.toUpperCase()})
									</Label>
									<Input
										id="price-{option.id}"
										name="price"
										type="number"
										min="0.50"
										step="0.01"
										required
										value={(option.priceCents / 100).toFixed(2)}
									/>
								</div>
								<div>
									<Label class="mb-1.5 text-white/40" for="badge-{option.id}">Badge</Label>
									<Input
										id="badge-{option.id}"
										name="badge"
										maxlength={24}
										value={option.badge}
										placeholder="Optional"
									/>
								</div>
								<div>
									<Label class="mb-1.5 text-white/40" for="order-{option.id}">Sort order</Label>
									<Input id="order-{option.id}" name="sortOrder" type="number" step={1} value={option.sortOrder} />
								</div>
								<div class="sm:col-span-2">
									<Label class="mb-1.5 text-white/40" for="description-{option.id}">Description</Label>
									<Input
										id="description-{option.id}"
										name="description"
										maxlength={300}
										value={option.description}
										placeholder="Optional"
									/>
								</div>
								<div class="flex items-end justify-between gap-3 sm:col-span-2 lg:col-span-4">
									<Label class="flex items-center gap-2 text-xs text-white/60 font-normal normal-case tracking-normal">
										<Input
											type="checkbox"
											name="enabled"
											checked={option.enabled}
											class="accent-indigo-500 h-auto w-auto border-0 bg-transparent p-0"
										/>
										Visible to users
									</Label>
									<Button
										variant="outline"
										size="sm"
										type="submit"
										class="border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
									>
										Save changes
									</Button>
								</div>
							</form>

							<div class="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 px-4 py-2.5">
								<div class="flex flex-wrap items-center gap-3 text-[10px] tracking-widest text-white/35 uppercase">
									<span class="text-white/60">{formatPrice(option.priceCents, data.settings.currency)}</span>
									<span>·</span>
									<span>{option.credits.toLocaleString()} {data.settings.creditName}</span>
									<Badge variant={option.enabled ? 'success' : 'default'}>
										{option.enabled ? 'Visible' : 'Hidden'}
									</Badge>
								</div>
								<div class="flex items-center gap-2">
									<form method="POST" action="?/toggle">
										<Input type="hidden" name="id" value={option.id} />
										<Input type="hidden" name="enabled" value={String(!option.enabled)} />
										<Button
											variant="outline"
											size="xs"
											type="submit"
											class="border border-white/10 px-2 py-1 text-[10px] font-semibold tracking-widest text-white/50 uppercase transition hover:border-white/20 hover:text-white"
										>
											{option.enabled ? 'Hide' : 'Show'}
										</Button>
									</form>
									<form method="POST" action="?/delete">
										<Input type="hidden" name="id" value={option.id} />
										<Button
											variant="outline"
											size="icon-xs"
											type="submit"
											class="border border-red-500/20 p-1.5 text-red-300/70 transition hover:border-red-500/40 hover:text-red-300 hover:bg-transparent"
											aria-label="Delete {option.label}"
										>
											<IconTrash class="h-3.5 w-3.5" />
										</Button>
									</form>
								</div>
							</div>
						</Card.Content>
					</Card.Root>
				{/each}
			</div>
		{/if}
	</section>
</div>
