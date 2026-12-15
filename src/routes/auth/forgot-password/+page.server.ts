import { getAuth } from '#lib/server/auth/auth.ts';
import { serverEnv } from '#lib/server/config/env.ts';
import { getBool } from '#lib/server/config/settings.ts';
import { isEmailReady } from '#lib/server/email/mailer.ts';
import { redirect } from '@sveltejs/kit';
import { forgotPasswordSchema } from '#lib/schemas.ts';
import { zod4 } from 'sveltekit-superforms/adapters';
import { superValidate, message } from 'sveltekit-superforms/server';
import type { Actions, PageServerLoad } from './$types';

const GENERIC_MESSAGE =
	'If an account exists for that email address, a password reset link is on its way. Check your inbox (and spam folder).';

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.session) {
		redirect(302, '/');
	}

	return {
		form: await superValidate(zod4(forgotPasswordSchema), { id: 'forgot-password' })
	};
};

export const actions: Actions = {
	default: async (event) => {
		const form = await superValidate(event.request, zod4(forgotPasswordSchema), {
			id: 'forgot-password'
		});

		if (!form.valid) {
			return message(form, 'Enter a valid email address.', { status: 400 });
		}

		const email = form.data.email.trim().toLowerCase();

		// Be honest when no mail can possibly arrive, instead of showing a
		// generic "check your inbox" for a reset link that was never sent.
		if (!isEmailReady() || !getBool('email.events.passwordReset')) {
			return message(
				form,
				'Password reset emails are not configured on this panel (SMTP is disabled, incomplete, or the password reset event is off). Ask an administrator to reset your password.',
				{ status: 400 }
			);
		}

		const baseUrl = serverEnv.BETTER_AUTH_URL || serverEnv.ORIGIN;
		const redirectTo = new URL('/auth/reset-password', baseUrl).href;

		try {
			await getAuth().api.requestPasswordReset({
				body: { email, redirectTo },
				headers: event.request.headers
			});
		} catch (cause) {
			const status =
				cause && typeof cause === 'object' && 'status' in cause
					? Number((cause as { status?: unknown }).status)
					: undefined;
			if (status === 429) {
				return message(form, 'Too many reset requests. Please try again shortly.', {
					status: 429
				});
			}
			console.error('Unable to request a password reset.', cause);
			// Still answer generically so this form cannot be used to probe
			// which addresses have accounts.
		}

		return message(form, GENERIC_MESSAGE);
	}
};
