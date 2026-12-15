<script lang="ts">
	import logo from '#lib/assets/logo.svg';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import { superForm } from 'sveltekit-superforms';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const setup = superForm(untrack(() => data.setupForm), { id: 'setup' });
	const { form, enhance, message: formMessage } = setup;

	// The adapter list is filtered server-side (no mock in production unless
	// opted in) and defaults to a real adapter there.
	const selectedDefinition = $derived(
		data.adapters.find((adapter) => adapter.id === $form.adapter)
	);
</script>

<svelte:head>
	<title>Set up</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center px-6 py-12">
	<Card.Root class="w-full max-w-2xl border-white/10 bg-[#1a1a1a] shadow-2xl shadow-black/60 py-0 gap-0">
		<Card.Content class="p-6 sm:p-8">
			<div class="flex items-center gap-4 border-b border-white/10 pb-6">
				<div class="flex h-14 w-14 shrink-0 items-center justify-center border border-white/10 bg-white/5">
					<img src={logo} alt="" class="h-8 w-auto" />
				</div>
				<div>
					<p class="text-[10px] font-semibold tracking-[0.2em] text-indigo-300 uppercase">First run</p>
					<h1 class="mt-1 text-xl font-extrabold tracking-tight text-white">Set up your dashboard</h1>
					<p class="mt-1 text-sm text-white/50">Create the first administrator account.</p>
				</div>
			</div>

			{#if $formMessage}
				<NoticeBanner tone="error" class="mt-5">
					{$formMessage}
				</NoticeBanner>
			{/if}

			<form method="POST" action="?/setup" class="mt-5 space-y-5" use:enhance>
				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<Label for="name" class="mb-1.5 text-[11px] tracking-wider text-white/50">Name</Label>
						<Input id="name" name="name" class="py-2.5" autocomplete="name" required bind:value={$form.name} />
					</div>
					<div>
						<Label for="email" class="mb-1.5 text-[11px] tracking-wider text-white/50">Email</Label>
						<Input id="email" name="email" type="email" class="py-2.5" autocomplete="email" required bind:value={$form.email} />
					</div>
					<div>
						<Label for="password" class="mb-1.5 text-[11px] tracking-wider text-white/50">Password</Label>
						<Input id="password" name="password" type="password" class="py-2.5" autocomplete="new-password" required bind:value={$form.password} />
					</div>
					<div>
						<Label for="confirmPassword" class="mb-1.5 text-[11px] tracking-wider text-white/50">
							Confirm password
						</Label>
						<Input
							id="confirmPassword"
							name="confirmPassword"
							type="password"
							class="py-2.5"
							autocomplete="new-password"
							required
							bind:value={$form.confirmPassword}
						/>
					</div>
				</div>

				<div class="border-t border-white/10 pt-5">
					<p class="mb-4 flex items-center gap-2 text-[10px] font-semibold tracking-widest text-white/40 uppercase">
						Settings
					</p>
					<div class="grid gap-4 sm:grid-cols-2">
						<div>
							<Label for="appName" class="mb-1.5 text-[11px] tracking-wider text-white/50">App name</Label>
							<Input id="appName" name="appName" class="py-2.5" bind:value={$form.appName} />
						</div>
						<div>
							<Label for="description" class="mb-1.5 text-[11px] tracking-wider text-white/50">Description</Label>
							<Input id="description" name="description" class="py-2.5" bind:value={$form.description} />
						</div>
					</div>
					<div class="mt-4">
						<Label for="logo" class="mb-1.5 text-[11px] tracking-wider text-white/50">Logo URL</Label>
						<div class="relative">
							<Input
								id="logo"
								name="logo"
								class="py-2.5 pl-9"
								bind:value={$form.logo}
								placeholder="https://example.com/logo.png"
							/>
						</div>
					</div>
					<div class="mt-4 grid gap-4 sm:grid-cols-2">
						<div>
							<Label for="adapter" class="mb-1.5 text-[11px] tracking-wider text-white/50">Panel adapter</Label>
							<Select id="adapter" name="adapter" bind:value={$form.adapter}>
								{#each data.adapters as adapter}
									<option value={adapter.id}>{adapter.label}</option>
								{/each}
							</Select>
							{#if selectedDefinition}
								<p class="mt-1.5 text-xs text-white/40">{selectedDefinition.description}</p>
							{/if}
							{#if !data.mockAllowed}
								<p class="mt-1 text-xs text-white/35">The Mock demo adapter is disabled in production.</p>
							{/if}
						</div>
						<div>
							<Label for="panelUrl" class="mb-1.5 text-[11px] tracking-wider text-white/50">Panel URL</Label>
							<Input
								id="panelUrl"
								name="panelUrl"
								class="py-2.5"
								bind:value={$form.panelUrl}
								placeholder="https://panel.example.com"
								required={selectedDefinition?.requiresUrl ?? false}
							/>
							<p class="mt-1.5 text-xs text-white/40">
								Required for Calagopus and Pterodactyl (https, or http on localhost).
							</p>
						</div>
					</div>
					<div class="mt-4">
						<Label for="panelToken" class="mb-1.5 text-[11px] tracking-wider text-white/50">Panel API token</Label>
						<Input
							id="panelToken"
							name="panelToken"
							type="password"
							class="py-2.5"
							autocomplete="off"
							placeholder="Required for Calagopus and Pterodactyl"
							required={selectedDefinition?.requiresToken ?? false}
							bind:value={$form.panelToken}
						/>
					</div>
					{#if selectedDefinition?.requiresClientToken}
						<div class="mt-4">
							<Label for="panelClientToken" class="mb-1.5 text-[11px] tracking-wider text-white/50">
								Panel client API token (Pterodactyl)
							</Label>
							<Input
								id="panelClientToken"
								name="panelClientToken"
								type="password"
								class="py-2.5"
								autocomplete="off"
								placeholder="Optional; enables console, files, power and other server features"
								bind:value={$form.panelClientToken}
							/>
						</div>
					{/if}
				</div>

				<Button
					type="submit"
					variant="default"
					class="flex w-full items-center justify-center gap-2 bg-white px-4 py-2.5 text-sm font-semibold text-black normal-case tracking-normal transition hover:bg-white/90"
				>
					Create administrator
				</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
