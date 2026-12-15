<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { untrack } from 'svelte';
	import IconMail from '@tabler/icons-svelte/icons/mail';
	import IconSend from '@tabler/icons-svelte/icons/send';
	import IconPlugConnected from '@tabler/icons-svelte/icons/plug-connected';
	import IconCheck from '@tabler/icons-svelte/icons/check';
	import IconAlertTriangle from '@tabler/icons-svelte/icons/alert-triangle';
	import IconTemplate from '@tabler/icons-svelte/icons/template';
	import IconBell from '@tabler/icons-svelte/icons/bell';
	import type { PageProps } from './$types';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { Select } from '#lib/components/ui/select/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import NoticeBanner from '#lib/components/app/NoticeBanner.svelte';
	import * as Card from '#lib/components/ui/card/index.js';

	let { data, form }: PageProps = $props();

	const feedback = $derived(form as { success?: string; error?: string } | null);

	// Local editable copies of the SMTP/event settings, initialized once from
	// the load data. Binding straight to `data` meant a failed save wiped
	// everything the admin had just typed; syncing back from `data` in an
	// $effect is just as bad — a successful Test connection reloads the
	// (still unsaved) server data and would reset the provider and fields
	// before Save is clicked. Bound state already matches what was submitted
	// after a save, so no resync is needed.
	let smtp = $state(untrack(() => ({ ...data.smtp })));
	let smtpPassword = $state('');
	let clearSmtpPassword = $state(false);
	let provider = $state(untrack(() => data.provider));
	let resendApiKey = $state('');
	let clearResendApiKey = $state(false);
	let requireVerification = $state(untrack(() => data.requireEmailVerification));
	let events = $state(untrack(() => data.events.map((event) => ({ ...event }))));

	const label = 'mb-1.5 block text-[11px] font-semibold tracking-wider text-white/50 uppercase';
	const sectionTitle = 'flex items-center gap-2 text-sm font-bold text-white';
	const secondaryButton =
		'flex items-center gap-2 border border-white/10 px-4 py-2 text-xs font-semibold text-white/70 transition hover:border-white/25 hover:text-white';

	// SvelteKit's enhance resets the <form> after a successful action. With
	// Test connection living in the same form, that wiped the typed values
	// before Save could submit them. Keep the values (the secrets are then
	// cleared explicitly after a successful save, but not after a verify).
	const keepFormValues: SubmitFunction = ({ action }) => async ({ result, update }) => {
		if (result.type === 'success' && action.search.includes('saveSmtp')) {
			smtpPassword = '';
			resendApiKey = '';
			clearSmtpPassword = false;
			clearResendApiKey = false;
		}
		await update({ reset: false });
	};

	const templateOptions = $derived(data.templates.filter((template) => template.key !== 'layout'));
</script>

<svelte:head>
	<title>Email - {data.branding.name}</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<p class="text-[10px] font-semibold tracking-[0.2em] text-indigo-300 uppercase">Configuration</p>
		<h1 class="mt-1 text-xl font-extrabold tracking-tight text-white">Email &amp; SMTP</h1>
		<p class="mt-1 max-w-2xl text-sm text-white/45">
			Send through an SMTP server or through Resend over HTTPS, choose which events trigger an email, and
			customise every message without touching the code. In-app notifications are always stored regardless of
			these settings.
		</p>
	</div>

	{#if feedback?.error}
		<NoticeBanner tone="error" class="flex items-start gap-2 px-4 py-3">
			<IconAlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
			<span>{feedback.error}</span>
		</NoticeBanner>
	{/if}
	{#if feedback?.success}
		<NoticeBanner tone="success" class="flex items-start gap-2 px-4 py-3">
			<IconCheck class="mt-0.5 h-4 w-4 shrink-0" />
			<span>{feedback.success}</span>
		</NoticeBanner>
	{/if}

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-5 sm:p-6">
			<div class="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 class={sectionTitle}><IconMail class="h-4 w-4 text-indigo-300" /> Email delivery</h2>
					<p class="mt-1 text-xs text-white/40">
						{data.configured
							? `Connected as ${data.smtp.fromEmail}`
							: 'Email delivery is not configured yet.'}
					</p>
				</div>
			</div>

			<form method="POST" action="?/saveSmtp" use:enhance={keepFormValues} class="mt-5 space-y-4">
				<Label
					class="flex items-center justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal"
				>
					<span>
						<span class="block text-sm text-white/70">Enable outgoing email</span>
						<span class="mt-0.5 block text-[11px] text-white/35">
							When disabled, no email is sent even if an event is enabled.
						</span>
					</span>
					<Input
						type="checkbox"
						name="smtp.enabled"
						value="true"
						class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
						bind:checked={smtp.enabled}
					/>
				</Label>


				<div>
					<Label class="mb-1.5 text-white/50" for="email.provider">Delivery provider</Label>
					<Select id="email.provider" name="email.provider" bind:value={provider}>
						<option value="smtp">SMTP server</option>
						<option value="resend">Resend (HTTP API)</option>
					</Select>
					<p class="mt-1.5 text-xs text-white/40">
						Resend sends over HTTPS — use it when outbound SMTP ports are blocked. The sender
						settings below apply to both providers.
					</p>
				</div>

				{#if provider === 'smtp'}
				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.host">SMTP host</Label>
						<Input id="smtp.host" name="smtp.host" bind:value={smtp.host} placeholder="smtp.example.com" />
					</div>
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.port">Port</Label>
						<Input id="smtp.port" name="smtp.port" type="number" min={1} max={65535} bind:value={smtp.port} />
					</div>
				</div>

				<div class="grid gap-2 sm:grid-cols-2">
					<Label
						class="flex items-center justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal"
					>
						<span>
							<span class="block text-sm text-white/70">Implicit TLS</span>
							<span class="mt-0.5 block text-[11px] text-white/35">Usually on for port 465.</span>
						</span>
						<Input
							type="checkbox"
							name="smtp.secure"
							value="true"
							class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
							bind:checked={smtp.secure}
						/>
					</Label>
					<Label
						class="flex items-center justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal"
					>
						<span>
							<span class="block text-sm text-white/70">Require STARTTLS</span>
							<span class="mt-0.5 block text-[11px] text-white/35">
								Upgrade the connection when the server supports it.
							</span>
						</span>
						<Input
							type="checkbox"
							name="smtp.requireTls"
							value="true"
							class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
							bind:checked={smtp.requireTls}
						/>
					</Label>
					<Label
						class="flex items-center justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal"
					>
						<span>
							<span class="block text-sm text-white/70">Disable STARTTLS</span>
							<span class="mt-0.5 block text-[11px] text-white/35">
								Send in plaintext even if the server offers STARTTLS.
							</span>
						</span>
						<Input
							type="checkbox"
							name="smtp.ignoreTls"
							value="true"
							class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
							bind:checked={smtp.ignoreTls}
						/>
					</Label>
				</div>

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.user">Username</Label>
						<Input id="smtp.user" name="smtp.user" bind:value={smtp.user} autocomplete="off" placeholder="Optional" />
					</div>
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.password">Password</Label>
						<Input
							id="smtp.password"
							name="smtp.password"
							type="password"
							autocomplete="new-password"
							bind:value={smtpPassword}
							placeholder={data.smtp.passwordSet ? 'Stored — leave blank to keep it' : 'Optional'}
						/>
						{#if data.smtp.passwordSet}
							<Label class="mt-2 flex items-center gap-2 text-xs text-white/50 font-normal normal-case tracking-normal">
								<Input
									type="checkbox"
									name="clearSmtpPassword"
									value="true"
									class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
									bind:checked={clearSmtpPassword}
								/>
								Remove the stored password
							</Label>
						{/if}
					</div>
				</div>


				{:else}
					<div>
						<Label class="mb-1.5 text-white/50" for="resend.apiKey">Resend API key</Label>
						<Input
							id="resend.apiKey"
							name="resend.apiKey"
							type="password"
							autocomplete="off"
							bind:value={resendApiKey}
							placeholder={data.resendApiKeySet ? 'Stored — leave blank to keep it' : 're_…'}
						/>
						{#if data.resendApiKeySet}
							<Label class="mt-2 flex items-center gap-2 text-xs text-white/50 font-normal normal-case tracking-normal">
								<Input
									type="checkbox"
									name="clearResendApiKey"
									value="true"
									class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
									bind:checked={clearResendApiKey}
								/>
								Remove the stored API key
							</Label>
						{/if}
						<p class="mt-1.5 text-xs text-white/40">
							Create a key under Resend → API Keys. The sender email below must be on a domain
							verified in Resend (or use onboarding@resend.dev to test sending to your own address).
						</p>
					</div>
				{/if}

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.fromEmail">Sender email</Label>
						<Input
							id="smtp.fromEmail"
							name="smtp.fromEmail"
							type="email"
							bind:value={smtp.fromEmail}
							placeholder="no-reply@example.com"
						/>
					</div>
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.fromName">Sender name</Label>
						<Input
							id="smtp.fromName"
							name="smtp.fromName"
							bind:value={smtp.fromName}
							placeholder={data.branding.name}
						/>
					</div>
				</div>

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<Label class="mb-1.5 text-white/50" for="smtp.replyTo">Reply-to address</Label>
						<Input
							id="smtp.replyTo"
							name="smtp.replyTo"
							type="email"
							bind:value={smtp.replyTo}
							placeholder="Optional"
						/>
					</div>
					<Label
						class="mt-5 flex items-center justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal"
					>
						<span>
							<span class="block text-sm text-white/70">Require verified email</span>
							<span class="mt-0.5 block text-[11px] text-white/35">
								Blocks sign-in until the address is verified.
							</span>
						</span>
						<Input
							type="checkbox"
							name="auth.requireEmailVerification"
							value="true"
							class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
							bind:checked={requireVerification}
						/>
					</Label>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<Button
						variant="default"
						size="default"
						type="submit"
						class="flex items-center gap-2 bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
					>
						<IconCheck class="h-4 w-4" />
						Save email settings
					</Button>
					<Button
						variant="outline"
						size="default"
						type="submit"
						formaction="?/verify"
						class={secondaryButton}
					>
						<IconPlugConnected class="h-3.5 w-3.5" />
						Test connection
					</Button>
					<span class="text-[11px] text-white/35">
						Test connection checks the values above without saving them.
					</span>
				</div>
			</form>
		</Card.Content>
	</Card.Root>

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-5 sm:p-6">
			<h2 class={sectionTitle}><IconBell class="h-4 w-4 text-indigo-300" /> Email events</h2>
			<p class="mt-1 text-xs text-white/40">
				Choose which actions send an email. The address always comes from the account that owns the event.
			</p>

			<form method="POST" action="?/saveEvents" use:enhance={keepFormValues} class="mt-5 space-y-3">
				<div class="grid gap-2 sm:grid-cols-2">
					{#each events as event (event.key)}
						<Label
							class="flex items-start justify-between gap-4 border border-white/10 bg-[#121212] px-3 py-2.5 font-normal normal-case tracking-normal"
						>
							<span>
								<span class="block text-sm text-white/70">{event.label}</span>
								<span class="mt-0.5 block text-[11px] leading-snug text-white/35">
									{event.description}
								</span>
							</span>
							<Input
								type="checkbox"
								name={event.key}
								value="true"
								class="h-4 w-4 accent-indigo-500 border-0 bg-transparent p-0"
								bind:checked={event.enabled}
							/>
						</Label>
					{/each}
				</div>

				<Button
					variant="default"
					size="default"
					type="submit"
					class="flex items-center gap-2 bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
				>
					<IconCheck class="h-4 w-4" />
					Save email events
				</Button>
			</form>
		</Card.Content>
	</Card.Root>

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-5 sm:p-6">
			<h2 class={sectionTitle}><IconTemplate class="h-4 w-4 text-indigo-300" /> Templates</h2>
			<p class="mt-1 text-xs text-white/40">
				HTML is supported. Use the variables listed under each editor; they are replaced when the email is sent. The
				base layout wraps every message, so edit it once to change the look of all emails.
			</p>
			<p class="mt-2 text-[11px] text-white/30">
				Customised templates are written to
				<code class="bg-black/30 px-1.5 py-0.5 font-mono text-white/45">{data.templateFile}</code>. Only changed
				templates are stored there; everything else comes from the built-in defaults.
			</p>

			<div class="mt-5 space-y-3">
				{#each data.templates as template (template.key)}
					<details class="border border-white/10 bg-[#121212]">
						<summary class="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
							<span class="flex items-center gap-3">
								<span class="text-sm font-semibold text-white">{template.name}</span>
								{#if template.customized}
									<Badge variant="primary">Customised</Badge>
								{/if}
							</span>
							<span class="text-[11px] text-white/35">{template.key}</span>
						</summary>

						<div class="border-t border-white/10 p-4">
							<p class="mb-4 text-xs text-white/40">{template.description}</p>

							<form method="POST" action="?/saveTemplate" use:enhance class="space-y-4">
								<Input type="hidden" name="key" value={template.key} />

								{#if template.key !== 'layout'}
									<div>
										<Label class="mb-1.5 text-white/50" for="subject-{template.key}">Subject</Label>
										<Input id="subject-{template.key}" name="subject" value={template.subject} />
									</div>
								{/if}

								<div>
									<Label class="mb-1.5 text-white/50" for="body-{template.key}">
										{template.key === 'layout' ? 'Layout HTML' : 'Body HTML'}
									</Label>
									<Textarea
										id="body-{template.key}"
										name="body"
										rows={16}
										spellcheck="false"
										class="font-mono text-xs leading-relaxed"
										value={template.body}
									/>
								</div>

								<div>
									<p class={label}>Available variables</p>
									<div class="flex flex-wrap gap-1.5">
										{#each template.variables as variable (variable.key)}
											<span
												class="border border-white/10 bg-black/30 px-2 py-1 font-mono text-[10px] text-white/55"
												title={variable.description}
											>
												{`{{${variable.key}}}`}
											</span>
										{/each}
									</div>
								</div>

								<div class="flex flex-wrap items-center gap-2">
									<Button
										variant="default"
										size="sm"
										type="submit"
										class="flex items-center gap-2 bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
									>
										<IconCheck class="h-3.5 w-3.5" />
										Save template
									</Button>
									<Button
										variant="outline"
										size="sm"
										type="submit"
										formaction="?/resetTemplate"
										class={secondaryButton}
										onclick={() => confirm('Restore this template to the built-in default?')}
									>
										Restore default
									</Button>
								</div>
							</form>
						</div>
					</details>
				{/each}
			</div>
		</Card.Content>
	</Card.Root>

	<Card.Root class="border-white/10 bg-[#1a1a1a] shadow-none py-0 gap-0">
		<Card.Content class="p-5 sm:p-6">
			<h2 class={sectionTitle}><IconSend class="h-4 w-4 text-indigo-300" /> Send a test</h2>
			<p class="mt-1 text-xs text-white/40">
				Save your SMTP settings first. You can send the generic test message or preview any real template with sample
				values.
			</p>

			<form method="POST" action="?/test" use:enhance class="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
				<div>
					<Label class="mb-1.5 text-white/50" for="test-to">Recipient</Label>
					<Input id="test-to" name="to" type="email" placeholder="you@example.com" required />
				</div>
				<div>
					<Label class="mb-1.5 text-white/50" for="test-template">Template</Label>
					<Select id="test-template" name="templateKey">
						<option value="">Generic test message</option>
						{#each templateOptions as template (template.key)}
							<option value={template.key}>{template.name}</option>
						{/each}
					</Select>
				</div>
				<Button
					variant="default"
					size="default"
					type="submit"
					class="flex items-center justify-center gap-2 bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400"
				>
					<IconSend class="h-4 w-4" />
					Send test
				</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
