<script lang="ts">
	import { superForm, fieldProxy } from 'sveltekit-superforms';
	import { untrack } from 'svelte';
	import { zod4Client } from 'sveltekit-superforms/adapters';
	import { fly } from 'svelte/transition';
	import IconBrandDiscord from '@tabler/icons-svelte/icons/brand-discord';
	import IconMail from '@tabler/icons-svelte/icons/mail';
	import IconLock from '@tabler/icons-svelte/icons/lock';
	import logo from '#lib/assets/logo.svg';
	import { loginSchema } from '#lib/schemas.ts';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const login = superForm(untrack(() => data.loginForm), {
		id: 'login',
		validators: zod4Client(loginSchema)
	});

	const discord = superForm(untrack(() => data.discordForm), { id: 'discord' });

	const email = fieldProxy(login, 'email');
	const password = fieldProxy(login, 'password');
	const { enhance: enhanceLogin, errors: loginErrors, message: loginMessage, submitting: loginSubmitting } = login;
	const { enhance: enhanceDiscord, message: discordMessage, submitting: discordSubmitting } = discord;

	let legalAccepted = $state(false);
	const agreeToLegal = async () => {
		if (!legalAccepted) return;
		await fetch('?/agreeLegal', { method: 'POST', body: new FormData() }).catch(() => undefined);
	};

	const inputCls =
		'appearance-none peer relative block pl-11 pt-5 pb-1.5 bg-transparent focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition duration-150';
	const iconCls =
		'absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40 peer-focus:text-white/60 pointer-events-none transition-all duration-150';
	const labelCls =
		'absolute left-9 top-1/2 -translate-y-1/2 text-sm text-white/40 pointer-events-none transition-all duration-150 peer-focus:top-0 peer-focus:-translate-y-1/2 peer-focus:px-1.5 peer-focus:bg-[#1a1a1a] peer-focus:text-[13px] peer-focus:text-white/70 peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:-translate-y-1/2 peer-[:not(:placeholder-shown)]:px-1.5 peer-[:not(:placeholder-shown)]:bg-[#1a1a1a] peer-[:not(:placeholder-shown)]:text-[13px] peer-[:not(:placeholder-shown)]:text-white/70';
	const fieldErrorCls = 'text-red-400 text-xs mt-1';
</script>

<svelte:head>
	<title>Sign in - {data.branding.name}</title>
</svelte:head>

<div class="min-h-screen flex items-center justify-center py-12 px-6 sm:px-10 lg:px-16">
	<div
		in:fly={{ y: -20, duration: 500 }}
		class="max-w-sm w-full space-y-6 bg-[#1a1a1a] border border-white/10 p-6 sm:p-8 shadow-2xl shadow-black/60"
	>
		<div>
			<img src={data.branding.logo || logo} alt={data.branding.name} class="mx-auto h-20 w-auto" />
			<h2 class="mt-3 text-center text-2xl font-extrabold text-white tracking-tight">Welcome Back</h2>
			<p class="mt-1 text-center text-sm text-white/60">Sign in to your account</p>
			{#if data.resetSuccess}
				<p class="mt-2 text-center text-sm text-indigo-300" role="status">
					Your password has been reset. Sign in with your new password.
				</p>
			{/if}
		</div>
		<form class="space-y-5" method="POST" action="?/login" use:enhanceLogin>
			<div class="space-y-4">
				<div class="relative">
					<IconMail class={iconCls} />
					<Input
						id="email"
						name="email"
						type="email"
						autocomplete="email"
						required
						placeholder=" "
						class={inputCls}
						bind:value={$email}
					/>
					<Label for="email" class={`${labelCls} font-normal normal-case tracking-normal leading-normal`}>Email address</Label>
				</div>
				{#if $loginErrors.email}
					<p class={fieldErrorCls} role="alert">{$loginErrors.email.join(' ')}</p>
				{/if}
				<div class="relative">
					<IconLock class={iconCls} />
					<Input
						id="password"
						name="password"
						type="password"
						autocomplete="current-password"
						required
						placeholder=" "
						class={inputCls}
						bind:value={$password}
					/>
					<Label for="password" class={`${labelCls} font-normal normal-case tracking-normal leading-normal`}>Password</Label>
				</div>
				{#if $loginErrors.password}
					<p class={fieldErrorCls} role="alert">{$loginErrors.password.join(' ')}</p>
				{/if}
				<div class="text-right">
					<a
						href="/auth/forgot-password"
						class="font-medium text-indigo-400 hover:text-indigo-300 text-sm transition duration-150 ease-in-out"
					>
						Forgot your password?
					</a>
				</div>
			</div>

			{#if $loginMessage}
				<div class="text-red-400 text-sm mt-2 text-center" role="alert">{$loginMessage}</div>
			{:else if $loginErrors._errors}
				{#each $loginErrors._errors as error}
					<div class="text-red-400 text-sm mt-2 text-center" role="alert">{error}</div>
				{/each}
			{/if}

			<div>
				<Button
					type="submit"
					disabled={$loginSubmitting || $discordSubmitting}
					variant="default"
					class="group relative w-full flex justify-center py-2.5 px-4 border border-transparent text-sm font-semibold rounded-none text-white bg-indigo-600 hover:bg-indigo-500 hover:scale-[1.02] active:scale-95 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#1a1a1a] focus:ring-indigo-500 transition duration-150 ease-in-out disabled:pointer-events-none disabled:opacity-50 normal-case tracking-normal"
				>
					{$loginSubmitting ? 'Signing in...' : 'Sign in'}
				</Button>
			</div>
		</form>
		<div class="mt-4">
			<div class="relative">
				<div class="absolute inset-0 flex items-center">
					<div class="w-full border-t border-white/10"></div>
				</div>
				<div class="relative flex justify-center text-sm">
					<span class="px-2 bg-[#1a1a1a] text-white/50">Or continue with</span>
				</div>
			</div>
			<div class="mt-4">
				{#if data.legalRequired}
					<Label class="mb-3 flex items-start gap-2 text-sm text-white/60 font-normal normal-case tracking-normal">
						<Checkbox bind:checked={legalAccepted} onchange={agreeToLegal} class="mt-0.5" />
						<span>
							I agree to the
							{#if data.legal.termsUrl}
								<a
									href={data.legal.termsUrl}
									target="_blank"
									rel="noopener noreferrer"
									class="text-indigo-300 hover:text-indigo-200 underline"
								>Terms of Service</a>
							{/if}
							{#if data.legal.termsUrl && data.legal.privacyUrl}
								and the
							{/if}
							{#if data.legal.privacyUrl}
								<a
									href={data.legal.privacyUrl}
									target="_blank"
									rel="noopener noreferrer"
									class="text-indigo-300 hover:text-indigo-200 underline"
								>Privacy Policy</a>
							{/if}
						</span>
					</Label>
				{/if}
				{#if $discordMessage}
					<div class="text-red-400 text-sm mb-2 text-center" role="alert">{$discordMessage}</div>
				{/if}
				<form method="POST" action="?/discord" use:enhanceDiscord>
					<Button
						type="submit"
						disabled={$loginSubmitting || $discordSubmitting || (data.legalRequired && !legalAccepted)}
						variant="default"
						class="w-full flex justify-center items-center py-2.5 px-4 border border-transparent rounded-none shadow-sm text-sm font-semibold text-white bg-[#5865f2] hover:bg-[#4752c4] hover:scale-[1.02] active:scale-95 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#1a1a1a] focus:ring-indigo-500 transition duration-150 ease-in-out disabled:pointer-events-none disabled:opacity-50 normal-case tracking-normal"
					>
						<IconBrandDiscord class="w-5 h-5 mr-2" />
						{$discordSubmitting ? 'Redirecting...' : 'Sign in with Discord'}
					</Button>
				</form>
			</div>
		</div>
		{#if data.registration}
			<div class="text-center mt-2">
				<a
					href="/auth/register"
					class="font-medium text-indigo-400 hover:text-indigo-300 text-sm transition duration-150 ease-in-out"
				>
					Don't have an account? Sign up
				</a>
			</div>
		{/if}
	</div>
</div>
