<script lang="ts">
	import { untrack } from 'svelte';
	import IconPlus from '@tabler/icons-svelte/icons/plus';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import IconClock from '@tabler/icons-svelte/icons/clock';
	import { adapter } from '#lib/adapter/client.ts';
	import { getServerPanel } from '#lib/panel/state.svelte.ts';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import { formatDateTime } from '#lib/format.ts';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import Modal from '#lib/components/app/Modal.svelte';
	import type { Schedule } from '#lib/adapter/sdk.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const panel = getServerPanel();

	let schedules = $state<Schedule[]>(untrack(() => [...data.schedules]));
	let newName = $state('');
	let newCron = $state('0 * * * *');
	let newAction = $state('save-all');
	let createOpen = $state(false);
	let creating = $state(false);
	let createError = $state('');

	const openCreate = () => {
		newName = '';
		newCron = '0 * * * *';
		newAction = 'save-all';
		createError = '';
		createOpen = true;
	};

	const createSchedule = async (event: SubmitEvent) => {
		event.preventDefault();
		if (!newName.trim()) return;

		creating = true;
		createError = '';

		try {
			const schedule = await adapter.createSchedule(panel.server.id, {
				name: newName.trim(),
				cron: newCron.trim() || '0 * * * *',
				action: newAction.trim() || 'save-all',
				enabled: true
			});
			schedules = [...schedules, schedule];
			createOpen = false;
			panel.showNotice('Schedule created.');
		} catch (cause) {
			createError = cause instanceof Error ? cause.message : 'Could not create schedule.';
		} finally {
			creating = false;
		}
	};

	const toggle = async (schedule: Schedule) => {
		try {
			const updated = await adapter.updateSchedule(panel.server.id, schedule.id, {
				enabled: !schedule.enabled
			});
			schedules = schedules.map((entry) => (entry.id === updated.id ? updated : entry));
			panel.showNotice(`${updated.name} ${updated.enabled ? 'enabled' : 'disabled'}.`);
		} catch (cause) {
			panel.showNotice(cause instanceof Error ? cause.message : 'Could not update schedule.');
		}
	};

	const deleteSchedule = async (schedule: Schedule) => {
		try {
			await adapter.deleteSchedule(panel.server.id, schedule.id);
			schedules = schedules.filter((entry) => entry.id !== schedule.id);
			panel.showNotice(`Schedule "${schedule.name}" deleted.`);
		} catch (cause) {
			panel.showNotice(cause instanceof Error ? cause.message : 'Could not delete schedule.');
		}
	};

	const formatRunDate = (value: string | null) => (value ? formatDateTime(value) : 'Never');
</script>

<div class="mb-4 flex flex-wrap items-center justify-between gap-3">
	<div>
		<h2 class="text-sm font-semibold text-white">Schedules</h2>
		<p class="text-xs text-white/40">Run commands or backups automatically on a cron cadence.</p>
	</div>
	{#if data.capabilities.schedules}
		<Button
			type="button"
			variant="outline"
			size="sm"
			onclick={openCreate}
			class="border-white/10 bg-white/5 text-white/80 hover:bg-white/10"
		>
			<IconPlus class="h-3.5 w-3.5" />
			New schedule
		</Button>
	{/if}
</div>

<Card.Root class="border border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-0">
	<Table.Root class="w-full text-left text-sm">
		<Table.Header>
			<Table.Row class="border-b border-white/10 text-[10px] tracking-widest text-white/40 uppercase">
				<Table.Head class="px-4 py-2 font-semibold">Schedule</Table.Head>
				<Table.Head class="px-4 py-2 font-semibold">Cron</Table.Head>
				<Table.Head class="px-4 py-2 font-semibold">Action</Table.Head>
				<Table.Head class="px-4 py-2 font-semibold">Last run</Table.Head>
				<Table.Head class="px-4 py-2 font-semibold">Next run</Table.Head>
				<Table.Head class="px-4 py-2"></Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each schedules as schedule (schedule.id)}
				<Table.Row class="border-b border-white/5 last:border-0 hover:bg-white/[0.02]">
					<Table.Cell class="px-4 py-2.5">
						<div class="flex items-center gap-2">
							<IconClock class="h-4 w-4 shrink-0 text-white/40" />
							<span class="text-xs text-white/80">{schedule.name}</span>
						</div>
					</Table.Cell>
					<Table.Cell class="px-4 py-2.5 font-mono text-xs text-white/40">{schedule.cron}</Table.Cell>
					<Table.Cell class="px-4 py-2.5 font-mono text-xs text-white/40">{schedule.action}</Table.Cell>
					<Table.Cell class="px-4 py-2.5 text-xs text-white/40">{formatRunDate(schedule.lastRun)}</Table.Cell>
					<Table.Cell class="px-4 py-2.5 text-xs text-white/40">{formatRunDate(schedule.nextRun)}</Table.Cell>
					<Table.Cell class="px-4 py-2.5">
						<div class="flex items-center justify-end gap-2">
							{#each schedule.actions ?? [] as action (action)}
								{#if action === 'toggle'}
									<Button
										type="button"
										variant="ghost"
										size="xs"
										onclick={() => toggle(schedule)}
										aria-label={schedule.enabled ? 'Disable schedule' : 'Enable schedule'}
										class="relative h-5 w-9 justify-start px-0 hover:bg-transparent active:translate-y-0 {schedule.enabled
											? 'border-indigo-500/40 bg-indigo-500/20'
											: 'border-white/10 bg-white/5'}"
									>
										<span
											class="absolute top-0.5 h-3.5 w-3.5 transition-all
												{schedule.enabled ? 'left-[18px] bg-indigo-400' : 'left-0.5 bg-white/40'}"
										></span>
									</Button>
								{:else if action === 'delete'}
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										onclick={() => deleteSchedule(schedule)}
										aria-label="Delete schedule"
										class="text-white/40 hover:bg-red-500/10 hover:text-red-300"
									>
										<IconTrash class="h-3.5 w-3.5" />
									</Button>
								{/if}
							{/each}
						</div>
					</Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</Card.Content></Card.Root>

<Modal
	open={createOpen}
	title="Create schedule"
	description="Run a command or backup automatically on a cron cadence."
	onclose={() => {
		if (!creating) createOpen = false;
	}}
>
	<form id="create-schedule" onsubmit={createSchedule} class="space-y-3">
		<div class="block">
			<Label class="text-[10px] tracking-widest text-white/40">Name</Label>
			<Input bind:value={newName} placeholder="Nightly restart" class="mt-1" />
		</div>
		<div class="block">
			<Label class="text-[10px] tracking-widest text-white/40">Cron</Label>
			<Input bind:value={newCron} placeholder="0 4 * * *" class="mt-1 font-mono text-xs" />
		</div>
		<div class="block">
			<Label class="text-[10px] tracking-widest text-white/40">Action</Label>
			<Input bind:value={newAction} placeholder="restart" class="mt-1 font-mono text-xs" />
		</div>
		{#if createError}
			<NoticeBanner tone="error" class="text-xs">{createError}</NoticeBanner>
		{/if}
	</form>

	{#snippet footer()}
		<Button
			type="button"
			variant="outline"
			onclick={() => (createOpen = false)}
			disabled={creating}
			class="border-white/10 bg-white/5 text-white/80 hover:bg-white/10"
		>
			Cancel
		</Button>
		<Button
			type="submit"
			form="create-schedule"
			disabled={creating || !newName.trim()}
			class="bg-indigo-500 text-white hover:bg-indigo-400"
		>
			{creating ? 'Creating...' : 'Create'}
		</Button>
	{/snippet}
</Modal>
