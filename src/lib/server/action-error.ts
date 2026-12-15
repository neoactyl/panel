import { fail } from '@sveltejs/kit';

export const DEFAULT_ACTION_MESSAGE = 'Something went wrong. Please try again.';

type CodedFailure = { message: string; code: string };

const isCodedFailure = (cause: unknown): cause is CodedFailure =>
	typeof cause === 'object' &&
	cause !== null &&
	'message' in cause &&
	'code' in cause &&
	typeof (cause as CodedFailure).message === 'string' &&
	typeof (cause as CodedFailure).code === 'string';

export type ActionFailureOptions = {
	status?: number;
	field?: string;
	data?: Record<string, unknown>;
};

/**
 * Build a form failure while hiding messages from unknown error types.
 * Domain errors that carry a code are safe to show to the user.
 * Defaults to status 400 with the message under the `error` key.
 */
export const actionFailure = <D extends Record<string, unknown> = Record<string, never>>(
	cause: unknown,
	fallback: string = DEFAULT_ACTION_MESSAGE,
	options: ActionFailureOptions & { data?: D } = {},
) => {
	const message = isCodedFailure(cause) ? cause.message : fallback;
	const status = options.status ?? 400;
	const field = options.field ?? 'error';

	return fail(status, { ...options.data, [field]: message } as { error: string } & D);
};
