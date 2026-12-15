<script lang="ts">
	import { superForm, fieldProxy } from 'sveltekit-superforms';
	import { untrack } from 'svelte';
	import { zod4Client } from 'sveltekit-superforms/adapters';
	import { fly } from 'svelte/transition';
	import IconLock from '@tabler/icons-svelte/icons/lock';
	import IconShieldLock from '@tabler/icons-svelte/icons/shield-lock';
	import logo from '#lib/assets/logo.svg';
	import { resetPasswordSchema } from '#lib/schemas.ts';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const reset = superForm(untrack(() => data.form), {
		id: 'reset-password',
		validators: zod4Client(resetPasswordSchema)
	});

	const newPassword = fieldProxy(reset, 'newPassword');
	const confirmPassword = fieldProxy(reset, 'confirmPassword');
	const { enhance, errors, message: formMessage, submitting } = reset;

	const inputCls =
		'appearance-none peer relative block pl-11 pt-5 pb-1.5 bg-transparent focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition duration-150';
	const iconCls =
		'absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40 peer-focus:text-white/60 pointer-events-none transition-all duration-150';
	const labelCls =
		'absolute left-9 top-1/2 -translate-y-1/2 text-sm text-white/40 pointer-events-none transition-all duration-150 peer-focus:top-0 peer-focus:-translate-y-1/2 peer-focus:px-1.5 peer-focus:bg-[#1a1a1a] peer-focus:text-[13px] peer-focus:text-white/70 peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:-translate-y-1/2 peer-[:not(:placeholder-shown)]:px-1.5 peer-[:not(:placeholder-shown)]:bg-[#1a1a1a] peer-[:not(:placeholder-shown)]:text-[13px] peer-[:not(:placeholder-shown)]:text-white/70';
	const fieldErrorCls = 'text-red-400 text-xs mt-1';
</script>

<svelte:head>
	<title>Reset password - {data.branding.name}</title>
</svelte:head>

<div class="min-h-screen flex items-center justify-center py-12 px-6 sm:px-10 lg:px-16">
	<div
		in:fly={{ y: -20, duration: 500 }}
		class="max-w-sm w-full space-y-6 bg-[#1a1a1a] border border-white/10 p-6 sm:p-8 shadow-2xl shadow-black/60"
	>
		<div>
			<img src={data.branding.logo || logo} alt={data.branding.name} class="mx-auto h-20 w-auto" />
			<h2 class="mt-3 text-center text-2xl font-extrabold text-white tracking-tight">Reset password</h2>
			<p class="mt-1 text-center text-sm text-white/60">Choose a new password for your account.</p>
		</div>

		{#if data.invalidLink}
			<div class="text-red-400 text-sm text-center" role="alert">{data.invalidLink}</div>
		{:else}
			<form class="space-y-5" method="POST" action="/auth/reset-password" use:enhance>
				<Input type="hidden" name="token" value={data.token} />
				<div class="space-y-4">
					<div class="relative">
						<IconLock class={iconCls} />
						<Input
							id="new-password"
							name="newPassword"
							type="password"
							autocomplete="new-password"
							minlength={8}
							required
							placeholder=" "
							class={inputCls}
							bind:value={$newPassword}
						/>
						<Label for="new-password" class={`${labelCls} font-normal normal-case tracking-normal leading-normal`}>New password</Label>
					</div>
					{#if $errors.newPassword}
						<p class={fieldErrorCls} role="alert">{$errors.newPassword.join(' ')}</p>
					{/if}
					<div class="relative">
						<IconShieldLock class={iconCls} />
						<Input
							id="confirm-password"
							name="confirmPassword"
							type="password"
							autocomplete="new-password"
							required
							placeholder=" "
							class={inputCls}
							bind:value={$confirmPassword}
						/>
						<Label for="confirm-password" class={`${labelCls} font-normal normal-case tracking-normal leading-normal`}>Confirm password</Label>
					</div>
					{#if $errors.confirmPassword}
						<p class={fieldErrorCls} role="alert">{$errors.confirmPassword.join(' ')}</p>
					{/if}
				</div>

				{#if $formMessage}
					<div class="text-red-400 text-sm mt-2 text-center" role="alert">{$formMessage}</div>
				{:else if $errors._errors}
					{#each $errors._errors as error}
						<div class="text-red-400 text-sm mt-2 text-center" role="alert">{error}</div>
					{/each}
				{/if}

				<div>
					<Button
						type="submit"
						disabled={$submitting}
						variant="default"
						class="group relative w-full flex justify-center py-2.5 px-4 border border-transparent text-sm font-semibold rounded-none text-white bg-indigo-600 hover:bg-indigo-500 hover:scale-[1.02] active:scale-95 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#1a1a1a] focus:ring-indigo-500 transition duration-150 ease-in-out disabled:pointer-events-none disabled:opacity-50 normal-case tracking-normal"
					>
						{$submitting ? 'Resetting...' : 'Reset password'}
					</Button>
				</div>
			</form>
		{/if}

		<div class="text-center mt-2 space-y-1">
			<div>
				<a
					href="/auth/forgot-password"
					class="font-medium text-indigo-400 hover:text-indigo-300 text-sm transition duration-150 ease-in-out"
				>
					Request a new reset link
				</a>
			</div>
			<div>
				<a
					href="/auth/login"
					class="font-medium text-indigo-400 hover:text-indigo-300 text-sm transition duration-150 ease-in-out"
				>
					Back to sign in
				</a>
			</div>
		</div>
	</div>
</div>
