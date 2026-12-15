<script lang="ts">
	import { enhance } from '$app/forms';
	import IconTicket from '@tabler/icons-svelte/icons/ticket';
	import IconExternalLink from '@tabler/icons-svelte/icons/external-link';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data, form }: PageProps = $props();

	let provider = $state('linkvertise');
	const isLinkvertise = $derived(provider.trim().toLowerCase() === 'linkvertise');
</script>

<svelte:head>
	<title>Economy - {data.branding.name}</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-4">
		<div>
			<h1 class="text-xl font-semibold tracking-tight text-white">Economy</h1>
			<p class="mt-1 text-sm text-white/50">
				Manage vouchers, earning tasks and referral rewards.
			</p>
		</div>
		<div class="flex gap-3">
			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="px-4 py-2 text-center">
				<div class="text-[10px] tracking-widest text-white/40 uppercase">Credits held</div>
				<div class="text-lg font-semibold text-white">{data.stats.credited}</div>
			</Card.Content></Card.Root>
			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="px-4 py-2 text-center">
				<div class="text-[10px] tracking-widest text-white/40 uppercase">Referrals</div>
				<div class="text-lg font-semibold text-white">{data.stats.referrals}</div>
			</Card.Content></Card.Root>
		</div>
	</div>

	{#if form?.error}
		<NoticeBanner tone="error" class="px-4 py-3">
			{form.error}
		</NoticeBanner>
	{/if}
	{#if form?.created}
		<NoticeBanner tone="success" class="px-4 py-3">
			{form.created}
		</NoticeBanner>
	{/if}

	<div class="grid gap-6 xl:grid-cols-2">
		<section class="space-y-3">
			<div class="flex items-center gap-2">
				<IconTicket class="size-4 text-white/50" />
				<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">
					Vouchers
				</h2>
			</div>

			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-4">
			<form
				method="POST"
				action="?/createVoucher"
				use:enhance
				class="space-y-3"
			>
				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<Label class="text-white/40" for="voucher-code">Code</Label>
						<Input id="voucher-code" name="code" required placeholder="WELCOME10" />
					</div>
					<div>
						<Label class="text-white/40" for="voucher-kind">Type</Label>
						<Select id="voucher-kind" name="kind">
							<option value="credits">Credits</option>
							<option value="resource">Resources</option>
						</Select>
					</div>
				</div>
				<div>
					<Label class="text-white/40" for="voucher-description">Description</Label>
					<Input id="voucher-description" name="description" />
				</div>
				<div class="grid gap-3 sm:grid-cols-4">
					<div>
						<Label class="text-white/40" for="voucher-credits">Credits</Label>
						<Input id="voucher-credits" name="credits" type="number" min={0} value="0" />
					</div>
					<div>
						<Label class="text-white/40" for="voucher-cpu">CPU %</Label>
						<Input id="voucher-cpu" name="cpu" type="number" min={0} value="0" />
					</div>
					<div>
						<Label class="text-white/40" for="voucher-memory">Memory MB</Label>
						<Input id="voucher-memory" name="memory" type="number" min={0} value="0" />
					</div>
					<div>
						<Label class="text-white/40" for="voucher-disk">Disk MB</Label>
						<Input id="voucher-disk" name="disk" type="number" min={0} value="0" />
					</div>
				</div>
				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<Label class="text-white/40" for="voucher-uses">Max uses (0 = unlimited)</Label>
						<Input id="voucher-uses" name="maxUses" type="number" min={0} value="0" />
					</div>
					<div>
						<Label class="text-white/40" for="voucher-expires">Expires</Label>
						<Input id="voucher-expires" name="expiresAt" type="datetime-local" />
					</div>
				</div>
				<Button
					variant="outline"
					size="sm"
					type="submit"
					class="w-full border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
				>
					Create voucher
				</Button>
			</form></Card.Content></Card.Root>

			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="divide-y divide-white/5 p-0">
				{#if data.vouchers.length === 0}
					<div class="px-4 py-4 text-sm text-white/40">No vouchers yet.</div>
				{/if}
				{#each data.vouchers as voucher (voucher.id)}
					<div class="flex items-center justify-between gap-3 px-4 py-3">
						<div class="min-w-0">
							<div class="font-mono text-sm tracking-widest text-white">{voucher.code}</div>
							<div class="text-xs text-white/40">
								{voucher.kind === 'resource'
									? `${voucher.cpu}% CPU · ${voucher.memory} MB · ${voucher.disk} MB`
									: `${voucher.credits} credits`}
								· {voucher.usedCount}{voucher.maxUses ? `/${voucher.maxUses}` : ''} used
							</div>
						</div>
						<div class="flex shrink-0 items-center gap-2">
							<form method="POST" action="?/toggleVoucher" use:enhance>
								<Input type="hidden" name="id" value={voucher.id} />
								<Input type="hidden" name="enabled" value={String(!voucher.enabled)} />
								<Button
									variant="outline"
									size="xs"
									type="submit"
									class="border px-2 py-1 text-[10px] font-semibold tracking-widest uppercase {voucher.enabled
										? 'border-emerald-500/30 text-emerald-300'
										: 'border-white/10 text-white/40'} hover:bg-transparent"
								>
									{voucher.enabled ? 'Enabled' : 'Disabled'}
								</Button>
							</form>
							<form method="POST" action="?/deleteVoucher" use:enhance>
								<Input type="hidden" name="id" value={voucher.id} />
								<Button
									variant="outline"
									size="icon-xs"
									type="submit"
									class="border border-red-500/20 p-1.5 text-red-300/70 transition hover:border-red-500/40 hover:text-red-300 hover:bg-transparent"
									aria-label="Delete voucher"
								>
									<IconTrash class="size-3.5" />
								</Button>
							</form>
						</div>
					</div>
				{/each}
			</Card.Content></Card.Root>
		</section>

		<section class="space-y-3">
			<div class="flex items-center gap-2">
				<IconExternalLink class="size-4 text-white/50" />
				<h2 class="text-[10px] font-semibold tracking-widest text-white/50 uppercase">Tasks</h2>
			</div>

			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-4">
			<form
				method="POST"
				action="?/createTask"
				use:enhance
				class="space-y-3"
			>
				<div class="grid gap-3 sm:grid-cols-2">
					<div>
						<Label class="text-white/40" for="task-title">Title</Label>
						<Input id="task-title" name="title" required />
					</div>
					<div>
						<Label class="text-white/40" for="task-provider">Provider</Label>
						<Input id="task-provider" name="provider" bind:value={provider} />
					</div>
				</div>
				<div>
					<Label class="text-white/40" for="task-description">Description</Label>
					<Input id="task-description" name="description" />
				</div>
				{#if isLinkvertise}
					<div class="border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-white/40">
						A Linkvertise link is generated automatically when a user starts this task. Rewards are
						credited as soon as they finish the Linkvertise step, so no destination URL is needed.
						<br />
						<span class="text-white/30">
							Set a Linkvertise publisher ID in Settings. Linkvertise tasks stay hidden until it is
							configured.
						</span>
					</div>
				{:else}
					<div>
						<Label class="text-white/40" for="task-url">Destination URL</Label>
						<Input id="task-url" name="url" type="url" required placeholder="https://example.com/reward" />
					</div>
				{/if}
				<div class="grid gap-3 sm:grid-cols-4">
					<div>
						<Label class="text-white/40" for="task-reward">Reward</Label>
						<Input id="task-reward" name="reward" type="number" min={0} value="10" />
					</div>
					<div>
						<Label class="text-white/40" for="task-cooldown">Cooldown h</Label>
						<Input id="task-cooldown" name="cooldownHours" type="number" min={0} value="24" />
					</div>
					<div>
						<Label class="text-white/40" for="task-min">Min secs</Label>
						<Input id="task-min" name="minSeconds" type="number" min={0} value="15" />
					</div>
					<div>
						<Label class="text-white/40" for="task-order">Sort</Label>
						<Input id="task-order" name="sortOrder" type="number" value="0" />
					</div>
				</div>
				<Button
					variant="outline"
					size="sm"
					type="submit"
					class="w-full border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
				>
					Create task
				</Button>
			</form></Card.Content></Card.Root>

			<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="divide-y divide-white/5 p-0">
				{#if data.tasks.length === 0}
					<div class="px-4 py-4 text-sm text-white/40">No tasks yet.</div>
				{/if}
				{#each data.tasks as task (task.id)}
					<div class="flex items-center justify-between gap-3 px-4 py-3">
						<div class="min-w-0">
							<div class="truncate text-sm text-white">{task.title}</div>
							<div class="truncate text-xs text-white/40">
								{task.provider} · +{task.reward} · {task.cooldownHours}h cooldown
							</div>
						</div>
						<div class="flex shrink-0 items-center gap-2">
							<form method="POST" action="?/toggleTask" use:enhance>
								<Input type="hidden" name="id" value={task.id} />
								<Input type="hidden" name="enabled" value={String(!task.enabled)} />
								<Button
									variant="outline"
									size="xs"
									type="submit"
									class="border px-2 py-1 text-[10px] font-semibold tracking-widest uppercase {task.enabled
										? 'border-emerald-500/30 text-emerald-300'
										: 'border-white/10 text-white/40'} hover:bg-transparent"
								>
									{task.enabled ? 'Enabled' : 'Disabled'}
								</Button>
							</form>
							<form method="POST" action="?/deleteTask" use:enhance>
								<Input type="hidden" name="id" value={task.id} />
								<Button
									variant="outline"
									size="icon-xs"
									type="submit"
									class="border border-red-500/20 p-1.5 text-red-300/70 transition hover:border-red-500/40 hover:text-red-300 hover:bg-transparent"
									aria-label="Delete task"
								>
									<IconTrash class="size-3.5" />
								</Button>
							</form>
						</div>
					</div>
				{/each}
			</Card.Content></Card.Root>
		</section>
	</div>

	<p class="text-xs text-white/30">
		Referral rewards and AFK limits are configured in Settings under Economy.
	</p>
</div>
