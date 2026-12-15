import { describe, expect, it } from 'vitest';
import { AdapterError } from './sdk.ts';

describe('AdapterError cause chaining', () => {
	it('preserves the original error as cause without changing the user-facing shape', () => {
		const original = new Error('socket hang up');
		const error = new AdapterError('The panel could not be reached.', 'NETWORK', undefined, original);

		expect(error.message).toBe('The panel could not be reached.');
		expect(error.code).toBe('NETWORK');
		expect(error.statusCode).toBeUndefined();
		expect(error.cause).toBe(original);
	});

	it('leaves cause undefined when no underlying error is supplied', () => {
		const error = new AdapterError('Nope.', 'VALIDATION', 422);

		expect(error.code).toBe('VALIDATION');
		expect(error.statusCode).toBe(422);
		expect(error.cause).toBeUndefined();
	});
});
