<script lang="ts">
	import { superForm } from 'sveltekit-superforms';
	import { untrack } from 'svelte';
	import IconShieldLock from '@tabler/icons-svelte/icons/shield-lock';
	import IconUser from '@tabler/icons-svelte/icons/user';
	import IconBan from '@tabler/icons-svelte/icons/ban';
	import IconTrash from '@tabler/icons-svelte/icons/trash';
	import * as Table from '#lib/components/ui/table/index.js';
	import { formatDate } from '#lib/format.ts';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data }: PageProps = $props();

	const { enhance: enhanceRole, message: roleMessage } = superForm(
		untrack(() => data.roleForm),
		{ id: 'role' },
	);
	const { enhance: enhanceBan, message: banMessage } = superForm(
		untrack(() => data.banForm),
		{ id: 'ban' },
	);
	const { enhance: enhanceDelete, message: deleteMessage } = superForm(
		untrack(() => data.deleteForm),
		{ id: 'delete' },
	);
</script>

<svelte:head>
	<title>Users - {data.branding.name}</title>
</svelte:head>

<div class="space-y-4">
	{#if $roleMessage && typeof $roleMessage !== 'string'}
		<NoticeBanner tone={$roleMessage.status === 'error' ? 'error' : 'success'}>
			{$roleMessage.text}
		</NoticeBanner>
	{/if}
	{#if $banMessage && typeof $banMessage !== 'string'}
		<NoticeBanner tone={$banMessage.status === 'error' ? 'error' : 'success'}>
			{$banMessage.text}
		</NoticeBanner>
	{/if}
	{#if $deleteMessage && typeof $deleteMessage !== 'string'}
		<NoticeBanner tone={$deleteMessage.status === 'error' ? 'error' : 'success'}>
			{$deleteMessage.text}
		</NoticeBanner>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-0">
			<Table.Root class="w-full min-w-[640px] text-left text-sm">
				<Table.Header>
					<Table.Row
						class="border-b border-white/10 text-[10px] tracking-widest text-white/40 uppercase hover:bg-transparent"
					>
						<Table.Head class="px-4 py-3 font-semibold">User</Table.Head>
						<Table.Head class="px-4 py-3 font-semibold">Role</Table.Head>
						<Table.Head class="px-4 py-3 font-semibold">Status</Table.Head>
						<Table.Head class="px-4 py-3 font-semibold">Joined</Table.Head>
						<Table.Head class="px-4 py-3 text-right font-semibold">Actions</Table.Head>
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each data.users as account (account.id)}
						<Table.Row class="border-b border-white/5 last:border-0">
							<Table.Cell class="px-4 py-3">
								<div class="flex items-center gap-3">
									<div class="flex h-8 w-8 items-center justify-center border border-white/10 bg-white/5">
										{#if account.role === 'admin'}
											<IconShieldLock class="h-4 w-4 text-indigo-300" />
										{:else}
											<IconUser class="h-4 w-4 text-white/40" />
										{/if}
									</div>
									<div class="min-w-0">
										<p class="truncate font-semibold text-white">
											{account.name}
											{#if account.id === data.user.id}
												<span class="ml-1 text-[10px] font-semibold tracking-wider text-indigo-300 uppercase">You</span>
											{/if}
										</p>
										<p class="truncate text-xs text-white/40">{account.email}</p>
									</div>
								</div>
							</Table.Cell>
							<Table.Cell class="px-4 py-3">
								<Badge variant={account.role === 'admin' ? 'primary' : 'default'}>
									{account.role ?? 'user'}
								</Badge>
							</Table.Cell>
							<Table.Cell class="px-4 py-3">
								{#if account.banned}
									<Badge variant="destructive">Banned</Badge>
								{:else}
									<span class="text-xs text-white/40">Active</span>
								{/if}
							</Table.Cell>
							<Table.Cell class="px-4 py-3 text-xs text-white/50">{formatDate(account.createdAt)}</Table.Cell>
							<Table.Cell class="px-4 py-3">
								<div class="flex justify-end gap-2">
									<a
										href="/admin/users/{account.id}"
										class="border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/10"
									>
										Resources
									</a>

									<form method="POST" action="?/role" use:enhanceRole>
										<Input type="hidden" name="userId" value={account.id} />
										<Input type="hidden" name="role" value={account.role === 'admin' ? 'user' : 'admin'} />
										<Button
											variant="outline"
											size="xs"
											type="submit"
											disabled={account.id === data.user.id}
											class="border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
										>
											{account.role === 'admin' ? 'Demote' : 'Promote'}
										</Button>
									</form>

									{#if account.role !== 'admin' && account.id !== data.user.id}
										<form method="POST" action="?/ban" use:enhanceBan>
											<Input type="hidden" name="userId" value={account.id} />
											<Input type="hidden" name="banned" value={account.banned ? 'false' : 'true'} />
											<Button
												variant="destructive"
												size="xs"
												type="submit"
												class="flex items-center gap-1.5 border border-red-500/20 bg-red-500/5 px-2.5 py-1.5 text-[11px] font-semibold text-red-300 transition hover:bg-red-500/10"
											>
												<IconBan class="h-3 w-3" />
												{account.banned ? 'Unban' : 'Ban'}
											</Button>
										</form>
									{/if}

									{#if account.id !== data.user.id}
										<form
											method="POST"
											action="?/delete"
											use:enhanceDelete
											onsubmit={() =>
												confirm('Are you sure you want to delete this user? This action cannot be undone.')}
										>
											<Input type="hidden" name="userId" value={account.id} />
											<Label class="flex items-center gap-2 cursor-pointer font-normal normal-case tracking-normal">
												<Input
													type="checkbox"
													name="deletePanelAccount"
													value="true"
													class="h-4 w-4 border-0 bg-transparent p-0"
												/>
												<span class="text-[11px] text-white/60">Delete panel account</span>
											</Label>
											<Button
												variant="destructive"
												size="xs"
												type="submit"
												class="flex items-center gap-1.5 border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-red-400 transition hover:bg-red-500/20"
											>
												<IconTrash class="h-3 w-3" />
												Delete
											</Button>
										</form>
									{/if}
								</div>
							</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</Card.Content>
	</Card.Root>

	{#if data.totalPages > 1}
		<nav class="flex items-center justify-between text-sm" aria-label="Users pages">
			<p class="text-xs text-white/40">
				Page {data.page} of {data.totalPages} · {data.total} users
			</p>
			<div class="flex gap-2">
				{#if data.page > 1}
					<a
						href="/admin/users?page={data.page - 1}"
						class="border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:bg-white/10"
					>
						Previous
					</a>
				{/if}
				{#if data.page < data.totalPages}
					<a
						href="/admin/users?page={data.page + 1}"
						class="border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:bg-white/10"
					>
						Next
					</a>
				{/if}
			</div>
		</nav>
	{/if}
</div>
