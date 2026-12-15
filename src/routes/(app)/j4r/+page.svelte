<script lang="ts">
	import { safeExternalUrl } from '#lib/client/url-policy.ts';
	import { enhance } from '$app/forms';
	import IconBrandDiscord from '@tabler/icons-svelte/icons/brand-discord';
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconRefresh from '@tabler/icons-svelte/icons/refresh';
	import IconExternalLink from '@tabler/icons-svelte/icons/external-link';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const claimed = $derived(form && 'claimed' in form ? (form.claimed ?? null) : null);
	const claimedGuildId = $derived(
		form && 'claimedGuildId' in form ? (form.claimedGuildId ?? null) : null
	);
</script>

<svelte:head>
	<title>Join for Resources - {data.branding.name}</title>
</svelte:head>

<div class="mx-auto max-w-2xl space-y-6">
	<div class="text-center">
		<IconBrandDiscord class="mx-auto size-10 text-indigo-400" />
		<h1 class="mt-3 text-xl font-semibold tracking-tight text-white">Join for Resources</h1>
		<p class="mt-1 text-sm text-white/50">
			Join our Discord community, verify your membership and claim your reward.
		</p>
	</div>

	{#if form?.error}
		<NoticeBanner tone="error" class="px-4 py-3 text-red-300">
			{form.error}
		</NoticeBanner>
	{/if}

	{#if claimed !== null}
		<NoticeBanner tone="success" class="px-4 py-3 text-emerald-300">
			<IconCheck class="mr-2 inline size-4" />
			{claimed > 0 ? `Reward claimed: ${claimed} credits.` : 'Your Discord membership is verified.'}
			{#if claimedGuildId}
				<span class="ml-1 text-emerald-200/60">({claimedGuildId})</span>
			{/if}
		</NoticeBanner>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-5">
		{#if !data.state.linked}
			<div class="space-y-4 text-center">
				<p class="text-sm text-white/50">
					Connect your Discord account to verify that you are a member of our server.
				</p>
				<form method="POST" action="?/link" use:enhance>
					<Button
						type="submit"
						variant="outline"
						size="xs"
						class="inline-flex items-center gap-2 border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
					>
						<IconBrandDiscord class="size-4" /> Link Discord account
					</Button>
				</form>
			</div>
		{:else}
			<div class="space-y-4">
				<div class="flex items-center justify-between border-b border-white/5 pb-3">
					<div>
						<div class="text-[10px] tracking-widest text-white/40 uppercase">Discord account</div>
						<div class="mt-1 text-sm text-white">
							{data.state.username || data.state.discordId}
						</div>
					</div>
					<Badge
						variant={data.state.verified ? 'success' : 'destructive'}
						class={data.state.verified
							? 'py-1 font-sans text-[10px] font-semibold tracking-widest'
							: 'py-1 font-sans text-[10px] font-semibold tracking-widest text-red-300'}
					>
						{data.state.verified ? 'Verified' : 'Not verified'}
					</Badge>
				</div>

				{#if data.state.error}
					<NoticeBanner tone="error" class="px-4 py-3 text-red-300">
						Discord verification failed: {data.state.error}
					</NoticeBanner>
				{/if}

				{#if data.state.scopeMissing}
					<NoticeBanner tone="warning" class="px-4 py-3">
						Your Discord link is missing the server list permission. Re-link your account to verify
						membership.
						<form method="POST" action="?/link" use:enhance class="mt-3">
							<Button
								type="submit"
								variant="outline"
								size="xs"
								class="inline-flex items-center gap-2 border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-[10px] font-semibold tracking-widest text-amber-100 uppercase transition hover:bg-amber-400/20"
							>
								<IconBrandDiscord class="size-4" /> Re-link Discord account
							</Button>
						</form>
					</NoticeBanner>
				{/if}

				{#if data.state.requiredGuildIds.length === 0}
					<NoticeBanner tone="warning" class="px-4 py-3">
						No Discord servers are configured for join-for-resources yet.
					</NoticeBanner>
				{/if}

				{#each data.state.guilds as guild (guild.guildId)}
					<div class="border border-white/10 bg-black/20 p-4">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div>
								<div class="text-[10px] tracking-widest text-white/40 uppercase">Server</div>
								<div class="mt-1 font-mono text-sm text-white/80">{guild.guildId}</div>
							</div>
							<Badge
								variant={guild.verified ? 'success' : guild.member ? 'warning' : 'destructive'}
								class={guild.verified || guild.member
									? 'py-1 font-sans text-[10px] font-semibold tracking-widest'
									: 'py-1 font-sans text-[10px] font-semibold tracking-widest text-red-300'}
							>
								{guild.claimedAt
									? 'Claimed'
									: guild.verified
										? 'Ready'
										: guild.member
											? 'Missing role'
											: 'Not joined'}
							</Badge>
						</div>

						<div class="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
							<div>
								<div class="text-[10px] tracking-widest text-white/40 uppercase">Membership</div>
								<div class="mt-1 text-white/70">{guild.member ? 'Present' : 'Not in server'}</div>
							</div>
							<div>
								<div class="text-[10px] tracking-widest text-white/40 uppercase">Roles</div>
								<div class="mt-1 text-white/70">{guild.roles.length}</div>
							</div>
							<div>
								<div class="text-[10px] tracking-widest text-white/40 uppercase">Required role</div>
								<div class="mt-1 text-white/70">
									{data.state.requiredRoleId && guild.guildId === data.state.guildId
										? guild.hasRequiredRole
											? 'Present'
											: 'Missing'
										: 'None'}
								</div>
							</div>
							<div>
								<div class="text-[10px] tracking-widest text-white/40 uppercase">Reward</div>
								<div class="mt-1 text-white/70">{data.reward} credits</div>
							</div>
						</div>

						{#if guild.claimedAt}
							<p class="mt-4 text-xs text-white/40">
								Claimed {new Date(guild.claimedAt).toLocaleString()}.
							</p>
						{:else}
							<div class="mt-4 flex flex-col gap-2 sm:flex-row">
								{#if !guild.member && data.inviteUrl}
									<a
										href={safeExternalUrl(data.inviteUrl)}
										target="_blank"
										rel="noopener noreferrer"
										class="flex flex-1 items-center justify-center gap-2 border border-indigo-500/40 bg-indigo-500/10 px-4 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase transition hover:bg-indigo-500/20"
									>
										<IconExternalLink class="size-4" /> Join server
									</a>
								{/if}
								<form method="POST" action="?/claim" use:enhance class="flex-1">
									<Input type="hidden" name="guildId" value={guild.guildId} />
									<Button
										type="submit"
										variant="outline"
										size="xs"
										disabled={!data.state.j4rEnabled || !guild.verified || data.state.scopeMissing}
										class="flex w-full items-center justify-center gap-2 border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-[10px] font-semibold tracking-widest text-emerald-200 uppercase transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
									>
										<IconCheck class="size-4" /> Claim reward
									</Button>
								</form>
							</div>
							{#if !guild.verified}
								<p class="mt-3 text-xs text-white/40">
									{#if !guild.member}
										Join this Discord server first, then re-check your membership.
									{:else if !guild.hasRequiredRole}
										You are in the server but missing the required role.
									{:else}
										Membership could not be verified yet.
									{/if}
								</p>
							{/if}
						{/if}
					</div>
				{/each}

				<form method="POST" action="?/verify" use:enhance>
					<Button
						type="submit"
						variant="outline"
						size="xs"
						class="flex w-full items-center justify-center gap-2 border border-white/10 px-4 py-2 text-[10px] font-semibold tracking-widest text-white/60 uppercase transition hover:border-white/20 hover:text-white"
					>
						<IconRefresh class="size-4" /> Re-check membership
					</Button>
				</form>
			</div>
		{/if}

		{#if !data.state.guildConfigured}
			<p class="mt-4 text-xs text-amber-300/80">
				The Discord guild is not configured yet. Ask an administrator to finish setup.
			</p>
		{/if}
	</Card.Content></Card.Root>
</div>
