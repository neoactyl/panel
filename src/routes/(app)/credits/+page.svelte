<script lang="ts">
	import PageHeader from '#lib/components/app/PageHeader.svelte';
	import { safeExternalUrl } from '#lib/client/url-policy.ts';
	import { enhance, type SubmitFunction } from '$app/forms';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import { formatDateOrDash, formatPrice } from '#lib/format.ts';

	import IconCoin from '@tabler/icons-svelte/icons/coin';
	import IconCreditCard from '@tabler/icons-svelte/icons/credit-card';
	import IconReceipt from '@tabler/icons-svelte/icons/receipt';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import IconGift from '@tabler/icons-svelte/icons/gift';
	import IconTicket from '@tabler/icons-svelte/icons/ticket';

	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let tab = $state('topup');
	let submitting = $state<string | null>(null);

	const submit =
		(name: string, external = false): SubmitFunction =>
		() => {
			submitting = name;
			return async ({ result, update }) => {
				if (external && result.type === 'redirect') {
					const target = safeExternalUrl(result.location);
					if (target !== '#') window.location.href = target;
					return;
				}
				submitting = null;
				await update();
			};
		};


	const triggerClass =
		'flex-none gap-2 rounded-none border border-transparent px-4 py-2 text-xs font-semibold tracking-widest text-white/50 uppercase transition ' +
		'hover:text-white/80 ' +
		'data-[state=active]:border-indigo-500/40 data-[state=active]:bg-indigo-500/15 data-[state=active]:text-indigo-200 data-[state=active]:shadow-none ' +
		'dark:data-[state=active]:border-indigo-500/40 dark:data-[state=active]:bg-indigo-500/15 dark:data-[state=active]:text-indigo-200';
</script>

<svelte:head>
	<title>Credits - {data.settings.creditName}</title>
</svelte:head>

{#snippet formMessage(action: string)}
	{#if form?.action === action}
		{#if form.error}
			<NoticeBanner tone="error" class="mb-4 px-4 py-3">
				{form.error}
			</NoticeBanner>
		{:else if form.success}
			<NoticeBanner tone="success" class="mb-4 px-4 py-3">
				{form.success}
			</NoticeBanner>
		{/if}
	{/if}
{/snippet}

<div class="space-y-6">
	<PageHeader
		eyebrow="Balance"
		title={`Buy ${data.settings.creditName}`}
		description="Top up your balance with Stripe to pay for servers, upgrades and renewals."
	>
		<div class="flex items-center gap-3 border border-white/10 bg-[#1a1a1a] px-5 py-3">
			<IconCoin class="size-5 text-amber-300/80" />
			<div>
				<p class="text-lg font-semibold text-white">{data.balance.toLocaleString()}</p>
				<p class="text-[10px] tracking-widest text-white/40 uppercase">
					{data.settings.creditName}
				</p>
			</div>
		</div>
	</PageHeader>

	{#if data.notice}
		<NoticeBanner tone="success" class="px-4 py-3">{data.notice}</NoticeBanner>
	{/if}
	{#if data.checkoutError}
		<NoticeBanner tone="warning" class="px-4 py-3">{data.checkoutError}</NoticeBanner>
	{/if}

	<Tabs.Root bind:value={tab} class="w-full">
		<Tabs.List
			class="mb-4 flex h-auto w-full flex-wrap justify-start gap-1 rounded-none border border-white/10 bg-[#121212] p-1"
		>
			<Tabs.Trigger value="topup" class={triggerClass}>
				<IconCreditCard class="size-4" /> Top up
			</Tabs.Trigger>
			<Tabs.Trigger value="history" class={triggerClass}>
				<IconReceipt class="size-4" /> History
			</Tabs.Trigger>
			<Tabs.Trigger value="gift" class={triggerClass}>
				<IconGift class="size-4" /> Gift
			</Tabs.Trigger>
			<Tabs.Trigger value="redeem" class={triggerClass}>
				<IconTicket class="size-4" /> Redeem
			</Tabs.Trigger>
		</Tabs.List>

		<!-- TOP UP -->
		<Tabs.Content value="topup" class="space-y-4">
			{@render formMessage('checkout')}

			{#if !data.settings.purchasesAllowed}
				<div
					class="flex items-start gap-3 border border-white/10 bg-[#1a1a1a] px-4 py-4 text-sm text-white/50"
				>
					<IconAlertTriangle class="mt-0.5 size-4 shrink-0 text-amber-300/70" />
					<p>Credit purchases are currently disabled by an administrator.</p>
				</div>
			{:else if !data.settings.stripeConfigured}
				<NoticeBanner
					tone="warning"
					class="flex items-start gap-3 px-4 py-4"
				>
					<IconAlertTriangle class="mt-0.5 size-4 shrink-0" />
					<p>
						Stripe is not connected yet. An administrator needs to add Stripe API keys in
						Settings before credits can be purchased.
					</p>
				</NoticeBanner>
			{:else}
				{#if data.options.length > 0}
					<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
						{#each data.options as option (option.id)}
							<form
								method="POST"
								action="?/checkout"
								class="flex"
								use:enhance={submit('checkout', true)}
							>
								<Input type="hidden" name="optionId" value={option.id} />
								<div
									class="flex w-full flex-col border border-white/10 bg-[#1a1a1a] p-5 transition hover:border-indigo-500/40"
								>
									<div class="flex items-start justify-between gap-3">
										<div>
											<p
												class="text-[10px] font-semibold tracking-widest text-indigo-300/70 uppercase"
											>
												{option.label}
											</p>
											<p class="mt-2 text-2xl font-extrabold tracking-tight text-white">
												{option.credits.toLocaleString()}
												<span class="text-sm font-medium text-white/40"
													>{data.settings.creditName}</span
												>
											</p>
										</div>
										{#if option.badge}
											<Badge
												variant="primary"
												class="shrink-0 border-indigo-500/40 py-1 font-sans text-[9px] font-semibold tracking-widest text-indigo-200"
											>
												{option.badge}
											</Badge>
										{/if}
									</div>

									{#if option.description}
										<p class="mt-3 text-xs text-white/40">{option.description}</p>
									{/if}

									<div class="mt-4 flex-1"></div>

									<Button
										type="submit"
										variant="outline"
										size="sm"
										disabled={submitting === 'checkout'}
										class="mt-4 w-full border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50"
									>
										{submitting === 'checkout'
											? 'Redirecting…'
											: `Buy for ${formatPrice(option.priceCents, data.settings.currency)}`}
									</Button>
								</div>
							</form>
						{/each}
					</div>
				{:else}
					<div
						class="border border-dashed border-white/10 bg-[#1a1a1a] px-4 py-8 text-center text-sm text-white/40"
					>
						No credit packages are available right now.
					</div>
				{/if}

				{#if data.settings.customEnabled}
					<form
						method="POST"
						action="?/checkout"
						class="border border-white/10 bg-[#1a1a1a] p-5"
						use:enhance={submit('checkout', true)}
					>
						<h3 class="text-sm font-semibold text-white">Choose your own amount</h3>
						<p class="mt-1 text-xs text-white/40">
							{formatPrice(data.settings.pricePerCredit, data.settings.currency)} per credit ·
							{data.settings.minCredits.toLocaleString()} to
							{data.settings.maxCredits.toLocaleString()} credits
						</p>
						<div class="mt-4 flex flex-wrap items-end gap-3">
							<div class="min-w-48 flex-1">
								<Label class="mb-1.5 text-[10px] tracking-widest text-white/40">Credits</Label>
								<Input
									name="credits"
									type="number"
									min={data.settings.minCredits}
									max={data.settings.maxCredits}
									step={1}
									required
									value={data.settings.minCredits}
									class="bg-black/30 focus:border-indigo-500"
								/>
							</div>
							<Button type="submit" variant="outline" size="sm" disabled={submitting === 'checkout'} class="border border-indigo-500/40 bg-indigo-500/10 px-5 py-2 text-xs font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50">
								{submitting === 'checkout' ? 'Redirecting…' : 'Continue to Stripe'}
							</Button>
						</div>
					</form>
				{/if}
			{/if}
		</Tabs.Content>

		<!-- HISTORY -->
		<Tabs.Content value="history">
			{#if data.history.length === 0}
				<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
					<Card.Content class="px-4 py-6 text-sm text-white/40">
					No credit purchases yet.
				</Card.Content></Card.Root>
			{:else}
				<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
					<Card.Content class="p-0">
						<div class="divide-y divide-white/5">
					{#each data.history as entry (entry.id)}
						<div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
							<div>
								<p class="text-sm font-semibold text-white">
									+{entry.credits.toLocaleString()}
									{data.settings.creditName}
								</p>
								<p class="text-[11px] text-white/35">{formatDateOrDash(entry.createdAt)}</p>
							</div>
							<div class="flex items-center gap-4">
								<span class="text-sm text-white/60">
									{entry.amountCents === null
										? '—'
										: formatPrice(entry.amountCents, entry.currency)}
								</span>
								<Badge variant="success" class="py-1 font-sans text-[9px] font-semibold tracking-widest">
									Completed
								</Badge>
							</div>
						</div>
					{/each}
				</div>
				</Card.Content></Card.Root>
			{/if}
		</Tabs.Content>

		<!-- GIFT -->
		<Tabs.Content value="gift">
			{@render formMessage('gift')}

			<form
				method="POST"
				action="?/gift"
				class="border border-white/10 bg-[#1a1a1a] p-5"
				use:enhance={submit('gift')}
			>
				<h3 class="text-sm font-semibold text-white">Send credits to another user</h3>
				<p class="mt-1 text-xs text-white/40">You can send credits to another user's balance.</p>
				<div class="mt-4 space-y-3">
					<div class="block">
						<Label class="mb-1.5 text-[10px] tracking-widest text-white/40">Recipient Email</Label>
						<Input name="recipientEmail" type="email" required class="bg-black/30 focus:border-indigo-500" />
					</div>
					<div class="block">
						<Label class="mb-1.5 text-[10px] tracking-widest text-white/40">Amount to Send</Label>
						<Input name="amount" type="number" min={1} step={1} required class="bg-black/30 focus:border-indigo-500" />
					</div>
					<Button type="submit" variant="outline" size="sm" disabled={submitting === 'gift'} class="border border-indigo-500/40 bg-indigo-500/10 px-5 py-2 text-xs font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50">
						{submitting === 'gift' ? 'Sending…' : 'Send Credits'}
					</Button>
				</div>
			</form>
		</Tabs.Content>

		<!-- REDEEM -->
		<Tabs.Content value="redeem">
			{@render formMessage('redeem')}

			<form
				method="POST"
				action="?/redeem"
				class="border border-white/10 bg-[#1a1a1a] p-5"
				use:enhance={submit('redeem')}
			>
				<h3 class="text-sm font-semibold text-white">Redeem a credit voucher</h3>
				<p class="mt-1 text-xs text-white/40">Enter your voucher code to redeem credits.</p>
				<div class="mt-4 space-y-3">
					<div class="block">
						<Label class="mb-1.5 text-[10px] tracking-widest text-white/40">Voucher Code</Label>
						<Input name="voucherCode" type="text" required class="bg-black/30 focus:border-indigo-500" />
					</div>
					<Button type="submit" variant="outline" size="sm" disabled={submitting === 'redeem'} class="border border-indigo-500/40 bg-indigo-500/10 px-5 py-2 text-xs font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50">
						{submitting === 'redeem' ? 'Redeeming…' : 'Redeem Voucher'}
					</Button>
				</div>
			</form>
		</Tabs.Content>
	</Tabs.Root>
</div>
