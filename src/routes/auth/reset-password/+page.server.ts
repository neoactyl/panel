import { getAuth } from '#lib/server/auth/auth.ts';
import { redirect } from '@sveltejs/kit';
import { resetPasswordSchema } from '#lib/schemas.ts';
import { zod4 } from 'sveltekit-superforms/adapters';
import { superValidate, message } from 'sveltekit-superforms/server';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	if (locals.session) {
		redirect(302, '/');
	}

	const token = url.searchParams.get('token') ?? '';
	const linkError = url.searchParams.get('error');
	const invalidLink = linkError
		? 'This reset link is invalid or has expired. Request a new one below.'
		: !token
			? 'This page needs a reset link from your email. Request a new one below.'
			: null;

	return {
		token,
		invalidLink,
		form: await superValidate(zod4(resetPasswordSchema), {
			id: 'reset-password',
			defaults: { token, newPassword: '', confirmPassword: '' }
		})
	};
};

export const actions: Actions = {
	default: async (event) => {
		const form = await superValidate(event.request, zod4(resetPasswordSchema), {
			id: 'reset-password'
		});

		if (!form.valid) {
			return message(
				form,
				form.errors.token?.[0] ??
					form.errors.newPassword?.[0] ??
					form.errors.confirmPassword?.[0] ??
					'Please review the highlighted fields.',
				{ status: 400 }
			);
		}

		try {
			await getAuth().api.resetPassword({
				body: { newPassword: form.data.newPassword, token: form.data.token },
				headers: event.request.headers
			});
		} catch (cause) {
			const status =
				cause && typeof cause === 'object' && 'status' in cause
					? Number((cause as { status?: unknown }).status)
					: undefined;
			if (status === 400) {
				return message(
					form,
					'This reset link is invalid or has expired. Request a new one.',
					{ status: 400 }
				);
			}
			console.error('Unable to reset the password.', cause);
			return message(form, 'The password could not be reset. Please try again.', {
				status: 500
			});
		}

		redirect(302, '/auth/login?reset=1');
	}
};
