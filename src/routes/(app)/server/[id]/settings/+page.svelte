<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { enhance } from '$app/forms';
	import IconSettings from '@tabler/icons-svelte/icons/settings';
	import IconCoins from '@tabler/icons-svelte/icons/coins';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import { adapter } from '#lib/adapter/client.ts';
	import { getServerPanel } from '#lib/panel/state.svelte.ts';
	import { formatDate } from '#lib/format.ts';
	import { formatTimeRemaining, getRenewalWindow } from '#lib/renewal-window.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const panel = getServerPanel();
	const server = $derived(data.server);
	const restricted = $derived(
		Boolean((data as { billingAccess?: { restricted?: boolean } }).billingAccess?.restricted),
	);
	let now = $state(Date.now());
	const renewalWindow = $derived(data.billing ? getRenewalWindow(data.billing, now) : null);

	onMount(() => {
		const timer = setInterval(() => (now = Date.now()), 30_000);
		return () => clearInterval(timer);
	});

	let serverName = $state(untrack(() => server.name));
	let serverDescription = $state(untrack(() => server.description));
	const supportsServerSettings = $derived(
		server.autoStart !== undefined || server.autoKillEnabled !== undefined || server.timezone !== undefined,
	);
	let autoStart = $state(untrack(() => server.autoStart ?? 'unless-stopped'));
	let autoKillEnabled = $state(untrack(() => server.autoKillEnabled ?? false));
	let autoKillSeconds = $state(untrack(() => String(server.autoKillSeconds ?? 30)));
	let serverTimezone = $state(untrack(() => server.timezone ?? ''));
	let savingSettings = $state(false);

	const saveSettings = async (event: SubmitEvent) => {
		event.preventDefault();
		savingSettings = true;

		try {
			await adapter.updateServer(server.id, {
				name: serverName.trim(),
				description: serverDescription.trim(),
				...(supportsServerSettings
					? {
							autoStart,
							autoKillEnabled,
							autoKillSeconds: Math.min(3600, Math.max(1, Number(autoKillSeconds) || 30)),
							timezone: serverTimezone.trim() || null,
						}
					: {}),
			});
			await invalidateAll();
			panel.showNotice('Settings saved.');
		} catch (cause) {
			panel.showNotice(cause instanceof Error ? cause.message : 'Could not save settings.');
		} finally {
			savingSettings = false;
		}
	};

	const reinstall = async () => {
		try {
			await adapter.reinstallServer(server.id);
			panel.showNotice('Server reinstall started.');
		} catch (cause) {
			panel.showNotice(cause instanceof Error ? cause.message : 'Could not reinstall server.');
		}
	};

	let confirmingDelete = $state(false);
	const deleteServer = async () => {
		try {
			await adapter.deleteServer(server.id);
			await goto('/server');
		} catch (cause) {
			panel.showNotice(cause instanceof Error ? cause.message : 'Could not delete server.');
		}
	};
</script>

<div class="mb-4">
	<h2 class="text-sm font-semibold text-white">Settings</h2>
	<p class="text-xs text-white/40">Rename the server, adjust its resources, or manage its lifecycle.</p>
</div>

{#if form?.error || form?.success}
	<NoticeBanner tone={form?.error ? 'error' : 'success'} class="mb-4">{form?.error ?? form?.success}</NoticeBanner>
{/if}

{#if !restricted}
	<Card.Root class="border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-6">
			<div class="mb-5 flex items-center gap-2 text-white/50">
				<IconSettings class="h-4 w-4" />
				<span class="text-xs font-semibold tracking-widest uppercase">Configuration</span>
			</div>
			<form onsubmit={saveSettings} class="flex max-w-lg flex-col gap-4">
				<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
					Name
					<Input bind:value={serverName} id="name" />
				</Label>

				<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
					Description
					<Input bind:value={serverDescription} id="description" />
				</Label>

				{#if supportsServerSettings}
					<div class="flex flex-col gap-1.5">
						<Label class="tracking-widest text-white/40">Auto-start behavior</Label>
						<Select bind:value={autoStart}>
							<option value="always">Always</option>
							<option value="unless-stopped">Unless stopped</option>
							<option value="never">Never</option>
						</Select>
					</div>

					<Label class="flex items-center gap-2 text-sm font-normal tracking-normal text-white/70 normal-case">
						<Checkbox bind:checked={autoKillEnabled} />
						<span>Kill server if it does not stop within</span>
					</Label>

					{#if autoKillEnabled}
						<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
							Auto-kill seconds
							<Input bind:value={autoKillSeconds} type="number" min={1} max={3600} id="auto-kill-seconds" />
						</Label>
					{/if}

					<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
						Timezone
						<Input bind:value={serverTimezone} placeholder="System default" id="timezone" />
					</Label>
				{/if}

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<p class="text-xs font-semibold tracking-widest text-white/40 uppercase">Docker image</p>
						<p class="mt-1 truncate font-mono text-xs text-white/60">{server.image}</p>
					</div>
					<div>
						<p class="text-xs font-semibold tracking-widest text-white/40 uppercase">Node</p>
						<p class="mt-1 font-mono text-xs text-white/60">{server.node}</p>
					</div>
				</div>

				<div class="flex items-center gap-3">
					<Button
						type="submit"
						variant="outline"
						size="sm"
						disabled={savingSettings}
						class="border-white/10 bg-white/5 text-sm text-white normal-case tracking-normal hover:bg-white/10"
					>
						{savingSettings ? 'Saving...' : 'Save changes'}
					</Button>
				</div>
			</form>
		</Card.Content>
	</Card.Root>

	<Card.Root class="mt-4 border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-6">
			<div class="mb-4 flex items-center gap-2 text-white/50">
				<IconSettings class="h-4 w-4" />
				<span class="text-xs font-semibold tracking-widest uppercase">Resources</span>
			</div>
			<p class="text-sm text-white/50">
				Change how much CPU, memory, and disk this server may use, along with its database and allocation limits. The
				total must stay within your remaining allocation.
			</p>

			{#if data.remaining}
				<p class="mt-2 border border-white/10 bg-[#121212] px-3 py-2 text-xs text-white/50">
					Remaining to allocate: {data.remaining.cpu}% CPU · {data.remaining.memory} MB memory ·
					{data.remaining.disk} MB disk
				</p>
			{/if}

			<form
				method="POST"
				action="?/resources"
				use:enhance={() =>
					async ({ result, update }) => {
						await update();
						if (result.type === 'success') await invalidateAll();
					}}
				class="mt-4 grid gap-4 sm:grid-cols-3"
			>
				<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
					CPU %
					<Input
						name="cpu"
						type="number"
						min={1}
						max={data.remaining?.cpu}
						step={1}
						required
						value={server.cpu.limit}
						id="cpu"
					/>
				</Label>
				<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
					Memory MB
					<Input
						name="ram"
						type="number"
						min={1}
						max={data.remaining?.memory}
						step={1}
						required
						value={server.memory.limit}
						id="memory-mb"
					/>
				</Label>
				<Label class="flex flex-col items-start gap-1.5 tracking-widest text-white/40">
					Disk MB
					<Input
						name="disk"
						type="number"
						min={1}
						max={data.remaining?.disk}
						step={1}
						required
						value={server.disk.limit}
						id="disk-mb"
					/>
				</Label>
				<div class="flex flex-col gap-1.5">
					<Label class="tracking-widest text-white/40">Database limit</Label>
					<Input
						name="databases"
						type="number"
						min={0}
						max={data.quota && data.quota.maxDatabases > 0 ? data.quota.maxDatabases : undefined}
						step="1"
						required
						value={server.databaseLimit ?? 0}
					/>
					<span class="text-[11px] text-white/30">0 disables databases</span>
				</div>
				<div class="flex flex-col gap-1.5">
					<Label class="tracking-widest text-white/40">Allocation limit</Label>
					<Input
						name="allocations"
						type="number"
						min={0}
						max={data.quota && data.quota.maxAllocations > 0 ? data.quota.maxAllocations + 1 : undefined}
						step="1"
						required
						value={server.allocationLimit ?? 0}
					/>
					<span class="text-[11px] text-white/30">Total ports, including the primary</span>
				</div>
				<div class="sm:col-span-3">
					<Button
						type="submit"
						variant="outline"
						size="sm"
						class="border-indigo-500/40 bg-indigo-500/10 text-sm text-indigo-200 normal-case tracking-normal hover:bg-indigo-500/20"
					>
						Save resources
					</Button>
				</div>
			</form>
		</Card.Content>
	</Card.Root>
{/if}

{#if data.renewal.enabled && data.billing && data.billing.status !== 'deleted'}
	<Card.Root class="mt-4 border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-6">
			<div class="mb-4 flex items-center gap-2 text-white/50">
				<IconCoins class="h-4 w-4" />
				<span class="text-xs font-semibold tracking-widest uppercase">Billing</span>
			</div>

			<dl class="grid gap-3 text-sm sm:grid-cols-3">
				<div>
					<dt class="text-[10px] font-semibold tracking-widest text-white/40 uppercase">Next renewal</dt>
					<dd class="mt-1 text-white/70">{formatDate(data.billing.nextRenewalAt)}</dd>
				</div>
				<div>
					<dt class="text-[10px] font-semibold tracking-widest text-white/40 uppercase">Renewal price</dt>
					<dd class="mt-1 text-white/70">
						{data.billing.renewalPrice.toLocaleString()}
						{data.renewal.currency}
					</dd>
				</div>
				<div>
					<dt class="text-[10px] font-semibold tracking-widest text-white/40 uppercase">Status</dt>
					<dd class="mt-1 text-white/70 uppercase">{data.billing.status}</dd>
				</div>
			</dl>

			<form method="POST" action="?/autoRenew" use:enhance class="mt-5 flex items-center gap-3">
				<Checkbox name="enabled" checked={data.billing.autoRenew} />
				<span class="text-sm text-white/60">Renew this server automatically</span>
				<Button
					type="submit"
					variant="outline"
					size="xs"
					class="border-white/10 bg-white/5 text-white/80 normal-case tracking-normal hover:bg-white/10"
				>
					Save
				</Button>
			</form>

			{#if data.billing.status !== 'deleted' && data.billing.renewalPrice > 0 && renewalWindow}
				<form method="POST" action="?/renew" use:enhance class="mt-3">
					<Button
						type="submit"
						variant="outline"
						size="sm"
						disabled={!renewalWindow.canRenew}
						title={renewalWindow.canRenew
							? `Renew for ${data.billing.renewalPrice.toLocaleString()} ${data.renewal.currency}`
							: 'Renewals open during the last 2% of the billing period.'}
						class="border-indigo-500/40 bg-indigo-500/10 text-sm text-indigo-200 normal-case tracking-normal hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-40"
					>
						{#if renewalWindow.canRenew}
							Renew now · {data.billing.renewalPrice.toLocaleString()}
							{data.renewal.currency}
						{:else}
							Renew in {formatTimeRemaining(renewalWindow.remainingMs)}
						{/if}
					</Button>
				</form>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}

<Card.Root class="mt-4 border border-red-500/20 bg-[#1a1a1a] shadow-none py-0 gap-0">
	<Card.Content class="p-6">
		<div class="mb-4 flex items-center gap-2 text-red-300/80">
			<IconAlertTriangle class="h-4 w-4" />
			<span class="text-xs font-semibold tracking-widest uppercase">Danger zone</span>
		</div>
		<p class="text-sm text-white/50">
			Deleting this server is permanent and removes all files, allocations and databases.
		</p>

		<div class="mt-4 flex flex-wrap items-center gap-2">
			{#if !restricted}
				<Button
					type="button"
					variant="outline"
					size="sm"
					onclick={reinstall}
					class="h-8 border-white/10 bg-white/5 px-3 py-2 text-white/80 normal-case tracking-normal hover:bg-white/10"
				>
					Reinstall server
				</Button>
			{/if}

			{#if confirmingDelete}
				<Button
					type="button"
					variant="outline"
					size="sm"
					onclick={deleteServer}
					class="h-8 border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300 normal-case tracking-normal hover:bg-red-500/20"
				>
					Yes, delete permanently
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => (confirmingDelete = false)}
					class="h-8 px-2 py-2 text-white/50 normal-case tracking-normal hover:bg-transparent hover:text-white"
				>
					Cancel
				</Button>
			{:else}
				<Button
					type="button"
					variant="outline"
					size="sm"
					onclick={() => (confirmingDelete = true)}
					class="h-8 border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300 normal-case tracking-normal hover:bg-red-500/20"
				>
					Delete server
				</Button>
			{/if}
		</div>
	</Card.Content>
</Card.Root>
