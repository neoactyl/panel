import { isAdmin } from '#lib/server/auth/admin.ts';

export const adminFormFailure = async <T>(form: T, locals: App.Locals) => {
	if (isAdmin(locals.user)) return null;

	const { message } = await import('sveltekit-superforms/server');
	return message(form as never, 'Administrator access is required.', { status: 403 });
};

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
