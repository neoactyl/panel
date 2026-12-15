import { describe, expect, it } from 'vitest';
import { AdapterError } from '#lib/adapter/sdk.ts';
import {
	adapterErrorJson,
	adapterErrorStatus,
	isUnsupportedAdapterError,
	throwAdapterError,
} from './adapter-error.ts';

describe('adapterErrorStatus', () => {
	it('prefers an explicit HTTP statusCode of 400 or above', () => {
		expect(adapterErrorStatus(new AdapterError('nope', 'UNKNOWN', 418))).toBe(418);
	});

	it('falls back to the code mapping without a usable statusCode', () => {
		expect(adapterErrorStatus(new AdapterError('nope', 'NOT_FOUND'))).toBe(404);
		expect(adapterErrorStatus(new AdapterError('nope', 'UNAUTHORIZED'))).toBe(403);
		expect(adapterErrorStatus(new AdapterError('nope', 'RATE_LIMITED'))).toBe(429);
		expect(adapterErrorStatus(new AdapterError('nope', 'VALIDATION'))).toBe(400);
		expect(adapterErrorStatus(new AdapterError('nope', 'UNSUPPORTED'))).toBe(501);
		expect(adapterErrorStatus(new AdapterError('nope', 'NETWORK'))).toBe(502);
		expect(adapterErrorStatus(new AdapterError('nope', 'UNKNOWN', 200))).toBe(502);
	});
});

describe('isUnsupportedAdapterError', () => {
	it('matches only UNSUPPORTED AdapterErrors', () => {
		expect(isUnsupportedAdapterError(new AdapterError('nope', 'UNSUPPORTED'))).toBe(true);
		expect(isUnsupportedAdapterError(new AdapterError('nope', 'NOT_FOUND'))).toBe(false);
		expect(isUnsupportedAdapterError(new Error('UNSUPPORTED'))).toBe(false);
		expect(isUnsupportedAdapterError(null)).toBe(false);
	});
});

describe('throwAdapterError', () => {
	it('throws a SvelteKit error carrying the mapped status and message', () => {
		try {
			throwAdapterError(new AdapterError('missing', 'NOT_FOUND'));
			expect.unreachable();
		} catch (cause) {
			const httpError = cause as { status: number; body: { message: string } };
			expect(httpError.status).toBe(404);
			expect(httpError.body.message).toBe('missing');
		}
	});

	it('rethrows non-adapter errors unchanged', () => {
		const original = new TypeError('boom');
		expect(() => throwAdapterError(original)).toThrow(original);
	});
});

describe('adapterErrorJson', () => {
	it('serializes message and code with the mapped status', async () => {
		const response = adapterErrorJson(new AdapterError('slow down', 'RATE_LIMITED'));
		expect(response.status).toBe(429);
		await expect(response.json()).resolves.toEqual({ message: 'slow down', code: 'RATE_LIMITED' });
	});
});
