import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

describe('settings reads before first load', () => {
	it('warns once and still returns the built-in default', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'neoactyl-settings-preload-'));
		process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
		process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-longer-than-32-characters';

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

		try {
			const settings = await import('./settings.ts');

			expect(settings.getSetting('brand.name')).toBe('Neoactyl');
			expect(settings.getSetting('quota.cpu')).toBe('400');
			expect(settings.getBool('auth.registration')).toBe(true);

			const preLoadWarnings = warn.mock.calls.filter(([message]) =>
				String(message).includes('was read before loadSettings()'),
			);
			expect(preLoadWarnings).toHaveLength(1);
			expect(String(preLoadWarnings[0]?.[0])).toContain('"brand.name"');
		} finally {
			warn.mockRestore();
		}
	});
});
