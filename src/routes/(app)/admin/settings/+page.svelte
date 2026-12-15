<script lang="ts">
	import { superForm } from 'sveltekit-superforms';
	import { untrack } from 'svelte';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import IconDeviceFloppy from '@tabler/icons-svelte/icons/device-floppy';
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import IconPhoto from '@tabler/icons-svelte/icons/photo';
	import IconWorld from '@tabler/icons-svelte/icons/world';
	import IconServer from '@tabler/icons-svelte/icons/server';
	import IconCpu from '@tabler/icons-svelte/icons/cpu';
	import IconLayout from '@tabler/icons-svelte/icons/layout';
	import IconAdjustments from '@tabler/icons-svelte/icons/adjustments';
	import IconCoins from '@tabler/icons-svelte/icons/coins';
	import IconBrandDiscord from '@tabler/icons-svelte/icons/brand-discord';
	import IconShieldLock from '@tabler/icons-svelte/icons/shield-lock';
	import logo from '#lib/assets/logo.svg';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data }: PageProps = $props();

	type SettingsTab = 'general' | 'infrastructure' | 'economy' | 'integrations' | 'security';

	let activeTab = $state<SettingsTab>('general');

	const { enhance: settingsEnhance, message: settingsMessage, submitting: saving } = superForm(
		untrack(() => data.settingsForm),
		{ id: 'settings' }
	);

	const saveStatus = $derived(
		$settingsMessage && typeof $settingsMessage !== 'string'
			? ($settingsMessage.status as 'success' | 'error')
			: null
	);

	const tabs: Array<{ id: SettingsTab; label: string; icon: typeof IconWorld }> = [
		{ id: 'general', label: 'General', icon: IconWorld },
		{ id: 'infrastructure', label: 'Infrastructure', icon: IconServer },
		{ id: 'economy', label: 'Economy', icon: IconCoins },
		{ id: 'integrations', label: 'Integrations', icon: IconBrandDiscord },
		{ id: 'security', label: 'Security', icon: IconShieldLock }
	];

	const sectionTitle = 'flex items-center gap-2 text-sm font-bold text-white';
	const toggleRow =
		'flex items-center justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5';
	const checked = (key: string) => data.current[key] === 'true';

	// Fall back to the first available adapter when the saved one is not
	// selectable (e.g. mock left over from an old setup in production, where
	// it is filtered out) so saving settings repairs the configuration.
	let selectedAdapter = $state(
		untrack(
			() =>
				data.adapters.find((adapter) => adapter.id === data.current['panel.adapter'])?.id ??
				data.adapters[0]?.id ??
				''
		)
	);
	const requiresClientToken = $derived(
		data.adapters.find((adapter) => adapter.id === selectedAdapter)?.requiresClientToken ?? false
	);
</script>

<svelte:head>
	<title>Settings - {data.branding.name}</title>
</svelte:head>

<form method="POST" use:settingsEnhance class="space-y-4" enctype="multipart/form-data">
	{#if $settingsMessage && typeof $settingsMessage !== 'string'}
		<NoticeBanner tone={$settingsMessage.status === 'error' ? 'error' : 'success'}>
			{$settingsMessage.text}
		</NoticeBanner>
	{/if}

	<nav class="flex flex-wrap gap-1 border border-white/10 bg-[#1a1a1a] p-1">
		{#each tabs as tab (tab.id)}
			{@const TabIcon = tab.icon}
			<Button
				variant="ghost"
				size="xs"
				type="button"
				onclick={() => (activeTab = tab.id)}
				aria-current={activeTab === tab.id ? 'page' : undefined}
				class={activeTab === tab.id
					? 'flex items-center gap-2 bg-indigo-500/15 px-3 py-2 text-[10px] font-semibold tracking-widest text-indigo-200 uppercase'
					: 'flex items-center gap-2 px-3 py-2 text-[10px] font-semibold tracking-widest text-white/40 uppercase transition hover:bg-white/5 hover:text-white/70'}
			>
				<TabIcon class="h-3.5 w-3.5" />
				{tab.label}
			</Button>
		{/each}
	</nav>

	<div class="space-y-4" class:hidden={activeTab !== 'general'}>
	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
		<h2 class={sectionTitle}><IconWorld class="h-4 w-4 text-indigo-300" /> Branding</h2>
		<div class="mt-5 grid gap-4 sm:grid-cols-2">
			<div>
				<Label class="mb-1.5 text-white/50" for="brand.name">App name</Label>
				<Input id="brand.name" name="brand.name" value={data.current['brand.name']} required />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="brand.description">Description</Label>
				<Input
					id="brand.description"
					name="brand.description"
					value={data.current['brand.description']}
				/>
			</div>
		</div>

		<div class="mt-4 grid gap-4 sm:grid-cols-[auto_1fr]">
			<div class="flex h-[86px] w-[86px] items-center justify-center border border-white/10 bg-[#121212]">
				<img src={data.logoPreview || logo} alt="" class="max-h-14 max-w-14 object-contain" />
			</div>
			<div class="space-y-3">
				<div>
					<Label class="mb-1.5 text-white/50" for="brand.logo">Logo URL</Label>
					<div class="relative">
						<IconPhoto class="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-white/30" />
						<Input
							id="brand.logo"
							name="brand.logo"
							class="pl-9"
							value={data.current['brand.logo']}
							placeholder={data.logoData ? 'Stored upload — leave blank to keep it' : 'https://example.com/logo.png'}
						/>
					</div>
				</div>
				<div class="grid gap-2 sm:grid-cols-2">
					<Label class="flex cursor-pointer items-center gap-2 border border-white/10 bg-[#121212] px-3 py-2 text-xs text-white/60 font-normal normal-case tracking-normal">
						<Input type="file" name="logoFile" accept="image/png,image/jpeg,image/webp,image/gif" class="max-w-full text-xs" />
					</Label>
					<Label class="flex items-center gap-2 text-xs text-white/50 font-normal normal-case tracking-normal">
						<Checkbox name="clearLogo" />
						Remove custom logo
					</Label>
				</div>
			</div>
		</div>
	</Card.Content></Card.Root>

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
		<h2 class={sectionTitle}><IconLayout class="h-4 w-4 text-indigo-300" /> Navigation &amp; access</h2>
		<div class="mt-5 grid gap-2 sm:grid-cols-2">
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Allow registrations</span>
				<Checkbox name="auth.registration" checked={checked('auth.registration')} />
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Enable UI sounds</span>
				<Checkbox name="ui.soundEnabled" checked={checked('ui.soundEnabled')} />
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Show AFK page</span>
				<Checkbox name="nav.afk" checked={checked('nav.afk')} />
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Show J4R page</span>
				<Checkbox name="nav.j4r" checked={checked('nav.j4r')} />
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Show Storefront page</span>
				<Checkbox name="nav.storefront" checked={checked('nav.storefront')} />
			</Label>
		</div>

		<div class="mt-5 grid gap-4 sm:grid-cols-2">
			<div>
				<Label class="mb-1.5 text-white/50" for="legal.termsUrl">Terms of Service URL</Label>
				<Input
					id="legal.termsUrl"
					name="legal.termsUrl"
					value={data.current['legal.termsUrl']}
					placeholder="/terms or https://example.com/terms"
				/>
				<p class="mt-1.5 text-xs text-white/40">
					When set, new accounts must accept the Terms of Service before registering (email or Discord).
				</p>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="legal.privacyUrl">Privacy Policy URL</Label>
				<Input
					id="legal.privacyUrl"
					name="legal.privacyUrl"
					value={data.current['legal.privacyUrl']}
					placeholder="/privacy or https://example.com/privacy"
				/>
				<p class="mt-1.5 text-xs text-white/40">
					When set, new accounts must accept the Privacy Policy before registering (email or Discord).
				</p>
			</div>
		</div>
	</Card.Content></Card.Root>
	</div>

	<div class="space-y-4" class:hidden={activeTab !== 'infrastructure'}>
	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
		<h2 class={sectionTitle}><IconServer class="h-4 w-4 text-indigo-300" /> Panel connection</h2>
		<div class="mt-5 grid gap-4 sm:grid-cols-2">
			<div>
				<Label class="mb-1.5 text-white/50" for="panel.adapter">Adapter</Label>
				<Select id="panel.adapter" name="panel.adapter" bind:value={selectedAdapter}>
					{#each data.adapters as adapter}
						<option value={adapter.id}>
							{adapter.label}
						</option>
					{/each}
				</Select>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="panel.url">Panel URL</Label>
				<Input
					id="panel.url"
					name="panel.url"
					value={data.current['panel.url']}
					placeholder="https://panel.example.com"
				/>
			</div>
		</div>
		<div class="mt-4">
			<Label class="mb-1.5 text-white/50" for="panel.token">Panel API token</Label>
			<Input
				id="panel.token"
				name="panel.token"
				type="password"
				placeholder={data.tokenSet
					? 'Leave blank to keep the current token'
					: 'Required for adapters that use an API token'}
			/>
			{#if data.tokenSet}
				<Label class="mt-2 flex items-center gap-2 text-xs text-white/50 font-normal normal-case tracking-normal">
					<Checkbox name="clearPanelToken" />
					Remove the stored token
				</Label>
			{/if}
		</div>
		{#if requiresClientToken}
			<div class="mt-4">
				<Label class="mb-1.5 text-white/50" for="panel.clientToken">Client API token (Pterodactyl)</Label>
				<Input
					id="panel.clientToken"
					name="panel.clientToken"
					type="password"
					placeholder={data.secretSet['panel.clientToken']
						? 'Leave blank to keep the current client token'
						: 'Optional; enables console, files, power and other server features'}
				/>
				<p class="mt-1 text-xs text-white/40">
					Pterodactyl uses separate Application and Client API keys. Use the Application key above
					for server management and add a Client key here for console, files, backups and power.
				</p>
				{#if data.secretSet['panel.clientToken']}
					<Label class="mt-2 flex items-center gap-2 text-xs text-white/50 font-normal normal-case tracking-normal">
						<Checkbox name="clear-panel.clientToken" />
						Remove the stored client token
					</Label>
				{/if}
			</div>
		{/if}
		<div class="mt-5 grid gap-2 sm:grid-cols-2">
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Link panel accounts on login</span>
				<Checkbox name="panel.linkAccounts" checked={checked('panel.linkAccounts')} />
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Create panel accounts on signup</span>
				<Checkbox name="panel.createAccounts" checked={checked('panel.createAccounts')} />
			</Label>
		</div>
	</Card.Content></Card.Root>

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
		<h2 class={sectionTitle}><IconCpu class="h-4 w-4 text-indigo-300" /> Resources &amp; servers</h2>
		<div class="mt-5 grid gap-4 sm:grid-cols-3">
			<div>
				<Label class="mb-1.5 text-white/50" for="quota.cpu">User CPU quota (%)</Label>
				<Input id="quota.cpu" name="quota.cpu" type="number" min={1} value={data.current['quota.cpu']} />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="quota.memory">User memory quota (MB)</Label>
				<Input id="quota.memory" name="quota.memory" type="number" min={1} value={data.current['quota.memory']} />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="quota.disk">User disk quota (MB)</Label>
				<Input id="quota.disk" name="quota.disk" type="number" min={1} value={data.current['quota.disk']} />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="quota.databases">Databases per server (0 = unlimited)</Label>
				<Input id="quota.databases" name="quota.databases" type="number" min={0} value={data.current['quota.databases']} />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="quota.allocations">Extra allocations per server (0 = unlimited)</Label>
				<Input id="quota.allocations" name="quota.allocations" type="number" min={0} value={data.current['quota.allocations']} />
			</div>
		</div>
		<div class="mt-4 grid gap-4 sm:grid-cols-3">
			<div>
				<Label class="mb-1.5 text-white/50" for="server.default.cpu">Default CPU (%)</Label>
				<Input id="server.default.cpu" name="server.default.cpu" type="number" min={1} value={data.current['server.default.cpu']} />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="server.default.memory">Default memory (MB)</Label>
				<Input id="server.default.memory" name="server.default.memory" type="number" min={1} value={data.current['server.default.memory']} />
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="server.default.disk">Default disk (MB)</Label>
				<Input id="server.default.disk" name="server.default.disk" type="number" min={1} value={data.current['server.default.disk']} />
			</div>
		</div>
		<div class="mt-4 grid gap-4 sm:grid-cols-2">
			<div>
				<Label class="mb-1.5 text-white/50" for="server.maxPerUser">Max servers per user (0 = unlimited)</Label>
				<Input id="server.maxPerUser" name="server.maxPerUser" type="number" min={0} value={data.current['server.maxPerUser']} />
			</div>
			<Label class="{toggleRow} mt-5 font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Allow users to create servers</span>
				<Checkbox name="server.allowCreate" checked={checked('server.allowCreate')} />
			</Label>
		</div>
	</Card.Content></Card.Root>

	</div>

	<div class="space-y-4" class:hidden={activeTab !== 'economy'}>
	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
		<h2 class={sectionTitle}><IconCoins class="h-4 w-4 text-amber-300/80" /> Credits &amp; renewals</h2>
		<p class="mt-1 text-xs text-white/40">
			Credits pay for new servers, resource upgrades, and recurring server renewals.
		</p>
		<div class="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<div>
				<Label class="mb-1.5 text-white/50" for="credits.currency">Currency name</Label>
				<Input
					id="credits.currency"
					name="credits.currency"
					maxlength={30}
					value={data.current['credits.currency']}
				/>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="credits.creationCost">Server creation cost</Label>
				<Input
					id="credits.creationCost"
					name="credits.creationCost"
					type="number"
					min={0}
					value={data.current['credits.creationCost']}
				/>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="credits.defaultRenewalPrice">Default renewal price</Label>
				<Input
					id="credits.defaultRenewalPrice"
					name="credits.defaultRenewalPrice"
					type="number"
					min={0}
					value={data.current['credits.defaultRenewalPrice']}
				/>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="credits.intervalDays">Renewal interval (days)</Label>
				<Input
					id="credits.intervalDays"
					name="credits.intervalDays"
					type="number"
					min={1}
					value={data.current['credits.intervalDays']}
				/>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="credits.retryHours">Retry window before expiry (hours)</Label>
				<Input
					id="credits.retryHours"
					name="credits.retryHours"
					type="number"
					min={0}
					value={data.current['credits.retryHours']}
				/>
			</div>
			<div>
				<Label class="mb-1.5 text-white/50" for="credits.deleteAfterDays">Delete suspended servers after (days)</Label>
				<Input
					id="credits.deleteAfterDays"
					name="credits.deleteAfterDays"
					type="number"
					min={0}
					value={data.current['credits.deleteAfterDays']}
				/>
			</div>
		</div>
		<div class="mt-5 grid gap-2 sm:grid-cols-2">
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Enable credits and renewals</span>
				<Checkbox name="credits.enabled" checked={checked('credits.enabled')} />
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Charge credits for new servers</span>
				<Checkbox
					name="credits.creationCostEnabled"
					checked={checked('credits.creationCostEnabled')}
				/>
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Allow credit purchases (Stripe)</span>
				<Checkbox
					name="credits.allowPurchase"
					checked={checked('credits.allowPurchase')}
				/>
			</Label>
			<Label class="{toggleRow} font-normal normal-case tracking-normal">
				<span class="text-sm text-white/70">Allow users to earn credits</span>
				<Checkbox name="credits.allowEarn" checked={checked('credits.allowEarn')} />
			</Label>
		</div>
	</Card.Content></Card.Root>
	</div>

	{#each data.extraSections as extra (extra.title)}
		<div class:hidden={activeTab !== extra.tab}><Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
			<h2 class={sectionTitle}><IconAdjustments class="h-4 w-4 text-indigo-300" /> {extra.title}</h2>
			<p class="mt-1 text-xs text-white/40">{extra.description}</p>
			<div class="mt-5 grid gap-4 sm:grid-cols-2">
				{#each extra.fields as field (field.key)}
					{#if field.type === 'boolean'}
						<Label class="flex items-start justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal">
							<span>
								<span class="block text-sm text-white/70">{field.label}</span>
								{#if field.help}
									<span class="mt-0.5 block text-[11px] leading-snug text-white/35">{field.help}</span>
								{/if}
							</span>
							<Checkbox name={field.key} checked={checked(field.key)} />
						</Label>
					{:else}
						<div>
							<Label class="mb-1.5 text-white/50" for={field.key}>{field.label}</Label>
							{#if field.type === 'secret'}
								<Input
									id={field.key}
									name={field.key}
									type="password"
									placeholder={data.secretSet[field.key]
										? 'Stored - leave blank to keep it'
										: (field.placeholder ?? '')}
								/>
								{#if data.secretSet[field.key]}
									<Label class="mt-2 flex items-center gap-2 text-xs text-white/50 font-normal normal-case tracking-normal">
										<Checkbox name={`clear-${field.key}`} />
										Remove the stored value
									</Label>
								{/if}
							{:else}
								<Input
									id={field.key}
									name={field.key}
									type={field.type === 'number' ? 'number' : 'text'}
									min={field.type === 'number' ? (field.min ?? 0) : undefined}
									max={field.type === 'number' ? field.max : undefined}
									value={data.current[field.key]}
									placeholder={field.placeholder}
								/>
							{/if}
							{#if field.help}
								<p class="mt-1.5 text-[11px] leading-snug text-white/35">{field.help}</p>
							{/if}
						</div>
					{/if}
				{/each}
			</div>
		</Card.Content></Card.Root></div>
	{/each}

	<div class:hidden={activeTab !== 'security'}><Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0"><Card.Content class="p-5 sm:p-6">
		<h2 class={sectionTitle}><IconAdjustments class="h-4 w-4 text-indigo-300" /> Server features</h2>
		<p class="mt-1 text-xs text-white/40">
			Disabled features are hidden from the sidebar and return 404 when visited directly.
		</p>
		<div class="mt-5 grid gap-2 sm:grid-cols-2">
			{#each data.features as feature (feature.key)}
				<Label class="{toggleRow} font-normal normal-case tracking-normal">
					<span class="text-sm text-white/70">{feature.label}</span>
					<Checkbox name={feature.key} checked={checked(feature.key)} />
				</Label>
			{/each}
		</div>
	</Card.Content></Card.Root></div>

	<div class="sticky bottom-4 flex items-center justify-end gap-3">
		<span aria-live="polite" class="text-xs font-semibold">
			{#if $saving}
				<span class="text-white/50">Saving…</span>
			{:else if saveStatus === 'success'}
				<span class="flex items-center gap-1.5 text-emerald-300">
					<IconCheck class="h-4 w-4" /> Settings saved
				</span>
			{:else if saveStatus === 'error'}
				<span class="flex items-center gap-1.5 text-red-300">
					<IconAlertTriangle class="h-4 w-4" /> Not saved
				</span>
			{/if}
		</span>
		<Button
			variant="default"
			size="default"
			type="submit"
			disabled={$saving}
			class="flex items-center gap-2 bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xl shadow-black/40 transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
		>
			<IconDeviceFloppy class="h-4 w-4" />
			{$saving ? 'Saving…' : 'Save settings'}
		</Button>
	</div>
</form>
