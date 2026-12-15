import { error, json } from '@sveltejs/kit';
import { AdapterError, type PanelErrorCode } from '#lib/adapter/sdk.ts';

const CODE_STATUSES: Record<PanelErrorCode, number> = {
	UNAUTHORIZED: 403,
	NOT_FOUND: 404,
	VALIDATION: 400,
	RATE_LIMITED: 429,
	UNSUPPORTED: 501,
	NETWORK: 502,
	UNKNOWN: 502,
};

export const adapterErrorStatus = (cause: AdapterError): number =>
	cause.statusCode !== undefined && cause.statusCode >= 400
		? cause.statusCode
		: CODE_STATUSES[cause.code];

export const isUnsupportedAdapterError = (cause: unknown): cause is AdapterError =>
	cause instanceof AdapterError && cause.code === 'UNSUPPORTED';

/** SvelteKit error() translation for endpoint/load catches. Never returns. */
export const throwAdapterError = (cause: unknown): never => {
	if (cause instanceof AdapterError) {
		error(adapterErrorStatus(cause), { message: cause.message });
	}
	throw cause;
};

/** JSON translation for endpoint catches. */
export const adapterErrorJson = (cause: AdapterError) =>
	json(
		{ message: cause.message, code: cause.code },
		{ status: adapterErrorStatus(cause) },
	);
