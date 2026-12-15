import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
	values: new Map<string, string>(),
	sent: [] as Array<Record<string, unknown>>,
	sendError: null as { name: string; message: string; statusCode: number } | null,
	listError: null as { name: string; message: string; statusCode: number } | null
}));

vi.mock('#lib/server/config/settings.ts', () => ({
	getSetting: (key: string) => store.values.get(key) ?? '',
	getBool: (key: string) => ['true', '1', 'yes', 'on'].includes((store.values.get(key) ?? '').toLowerCase()),
	getNumber: (key: string) => Number(store.values.get(key) ?? 0),
	getBranding: () => ({ name: 'Neoactyl', logo: '', description: 'Game servers' })
}));

vi.mock('resend', () => ({
	Resend: class {
		emails = {
			send: async (payload: Record<string, unknown>) => {
				store.sent.push(payload);
				if (store.sendError) return { data: null, error: store.sendError };
				return { data: { id: 're_test_message_1' }, error: null };
			}
		};
		domains = {
			list: async () => {
				if (store.listError) return { data: null, error: store.listError };
				return { data: { data: [] }, error: null };
			}
		};
	}
}));

import {
	getMailConfig,
	isEmailReady,
	resetEmailTransport,
	sendRawEmail,
	verifyMailConnection
} from './mailer.ts';

const useResend = () => {
	store.values.set('email.provider', 'resend');
	store.values.set('smtp.enabled', 'true');
	store.values.set('resend.apiKey', 're_test_key_123');
	store.values.set('smtp.fromEmail', 'no-reply@example.com');
	store.values.set('smtp.fromName', 'Neoactyl');
	store.values.set('smtp.replyTo', 'support@example.com');
};

beforeEach(() => {
	store.values.clear();
	store.sent.length = 0;
	store.sendError = null;
	store.listError = null;
	resetEmailTransport();
});

describe('Resend mail provider', () => {
	it('reports ready only with an API key and sender when enabled', () => {
		useResend();
		expect(getMailConfig().provider).toBe('resend');
		expect(isEmailReady()).toBe(true);

		store.values.set('resend.apiKey', '');
		expect(isEmailReady()).toBe(false);
	});

	it('sends over the Resend HTTP API with a formatted From header', async () => {
		useResend();

		const result = await sendRawEmail({
			to: 'user@example.com',
			subject: 'Hello',
			html: '<p>Hi there</p>'
		});

		expect(result).toEqual({ sent: true, messageId: 're_test_message_1' });
		expect(store.sent).toHaveLength(1);
		expect(store.sent[0]).toMatchObject({
			from: '"Neoactyl" <no-reply@example.com>',
			to: 'user@example.com',
			subject: 'Hello',
			html: '<p>Hi there</p>',
			replyTo: 'support@example.com'
		});
		expect(String(store.sent[0]?.text)).toContain('Hi there');
	});

	it('surfaces Resend rejection reasons instead of a generic failure', async () => {
		useResend();
		store.sendError = {
			name: 'validation_error',
			message: 'The no-reply@example.com domain is not verified',
			statusCode: 422
		};

		const result = await sendRawEmail({ to: 'user@example.com', subject: 'Hi', html: '<p>x</p>' });

		expect(result.sent).toBe(false);
		expect(result.reason).toContain('Resend rejected the message');
		expect(result.reason).toContain('domain is not verified');
	});

	it('verifies the API key via domains.list', async () => {
		useResend();

		await expect(verifyMailConnection()).resolves.toEqual({ sent: true });

		store.listError = { name: 'unauthorized', message: 'API key is invalid', statusCode: 401 };
		resetEmailTransport();
		const rejected = await verifyMailConnection();
		expect(rejected.sent).toBe(false);
		expect(rejected.reason).toContain('API key is invalid');
	});

	it('verifies unsaved Resend values passed in explicitly', async () => {
		store.values.set('email.provider', 'smtp');

		const result = await verifyMailConnection({ provider: 'resend', resendApiKey: 're_unsaved' });

		expect(result).toEqual({ sent: true });
	});

	it('does not send when email is disabled', async () => {
		useResend();
		store.values.set('smtp.enabled', 'false');

		const result = await sendRawEmail({ to: 'user@example.com', subject: 'Hi', html: '<p>x</p>' });

		expect(result).toEqual({ sent: false, reason: 'Email is disabled.' });
		expect(store.sent).toHaveLength(0);
	});
});
