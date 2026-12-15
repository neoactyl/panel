import { message } from 'sveltekit-superforms/server';
import { isAdmin } from '#lib/server/auth/admin.ts';

export const adminFormFailure = <T>(form: T, locals: App.Locals) =>
	isAdmin(locals.user)
		? null
		: message(form as never, 'Administrator access is required.', { status: 403 });

/** Returns the first error message attached to a validated superforms object. */
export const firstFormError = (form: unknown): string => {
	const errors = ((form as { errors?: unknown })?.errors ?? {}) as Record<string, unknown>;

	for (const value of Object.values(errors)) {
		const flat = Array.isArray(value) ? value.flat?.() ?? value : [value];
		for (const entry of flat) {
			if (typeof entry === 'string' && entry) return entry;
		}
	}

	return 'Check the form and try again.';
};
