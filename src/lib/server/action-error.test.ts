import { describe, expect, it } from 'vitest';
import { actionFailure, DEFAULT_ACTION_MESSAGE } from './action-error.ts';

const coded = (message: string) => Object.assign(new Error(message), { code: 'SOME_CODE' });

describe('actionFailure', () => {
	it('shows coded domain error messages at status 400 under the error key by default', () => {
		const failure = actionFailure(coded('Not enough credits.'));

		expect(failure.status).toBe(400);
		expect(failure.data).toEqual({ error: 'Not enough credits.' });
	});

	it('hides messages from uncoded errors behind the fallback', () => {
		const failure = actionFailure(new Error('database exploded'));

		expect(failure.data).toEqual({ error: DEFAULT_ACTION_MESSAGE });
	});

	it('supports a custom fallback, status, field name, and extra data', () => {
		const failure = actionFailure(new Error('database exploded'), 'Could not renew.', {
			status: 402,
			field: 'message',
			data: { action: 'gift' }
		});

		expect(failure.status).toBe(402);
		expect(failure.data).toEqual({ action: 'gift', message: 'Could not renew.' });
	});
});
