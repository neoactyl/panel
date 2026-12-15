import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

type PanelAuthModule = typeof import('./panel-auth.ts');
type SettingsModule = typeof import('#lib/server/config/settings.ts');

let panelAuth: PanelAuthModule;
let settings: SettingsModule;

const calls: Array<{ pathname: string; body: unknown }> = [];

const stubFetch = (handler: (url: URL, init?: RequestInit) => Response) => {
	calls.length = 0;
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = new URL(String(input));
			calls.push({
				pathname: url.pathname,
				body: init?.body ? JSON.parse(String(init.body)) : null,
			});
			return handler(url, init);
		}),
	);
};

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-panel-auth-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-longer-than-32-characters';

	const { db } = await import('#lib/server/db/index.ts');
	const { sql } = await import('drizzle-orm');
	await db.run(sql`CREATE TABLE IF NOT EXISTS user (
		id TEXT PRIMARY KEY NOT NULL,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE,
		email_verified INTEGER NOT NULL DEFAULT 0,
		image TEXT,
		role TEXT,
		banned INTEGER DEFAULT 0,
		ban_reason TEXT,
		ban_expires INTEGER,
		stripe_customer_id TEXT,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(sql`CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(sql`CREATE TABLE IF NOT EXISTS panel_account (
		user_id TEXT PRIMARY KEY NOT NULL REFERENCES user(id) ON DELETE CASCADE,
		panel_user_id TEXT NOT NULL UNIQUE,
		panel_email TEXT NOT NULL,
		linked_at INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsecond') * 1000 AS INTEGER))
	)`);
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES
			('user-1', 'Test User', 'one@example.com'),
			('user-2', 'Second User', 'two@example.com')`,
	);

	settings = await import('#lib/server/config/settings.ts');
	await settings.loadSettings(true);
	await settings.updateSettings({
		'panel.adapter': 'calagopus',
		'panel.url': 'https://panel.example.com',
		'panel.token': 'panel-token',
		'panel.linkAccounts': 'true',
	});

	panelAuth = await import('./panel-auth.ts');
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('verifyPanelLogin', () => {
	it('returns the panel identity on successful login', async () => {
		stubFetch(() =>
			json({ user: { uuid: 'p-1', email: 'Owner@Example.com', username: 'owner' } }),
		);

		await expect(panelAuth.verifyPanelLogin('owner@example.com', 'secret')).resolves.toEqual({
			id: 'p-1',
			email: 'Owner@Example.com',
			username: 'owner',
		});
		expect(calls[0]?.pathname).toBe('/api/auth/login');
		expect(calls[0]?.body).toEqual({ user: 'owner@example.com', password: 'secret' });
	});

	it('derives the username from the email local part when absent', async () => {
		stubFetch(() => json({ user: { uuid: 'p-2', email: 'plain@example.com' } }));

		await expect(panelAuth.verifyPanelLogin('plain@example.com', 'secret')).resolves.toMatchObject({
			id: 'p-2',
			username: 'plain',
		});
	});

	it('returns null on rejected credentials', async () => {
		stubFetch(() => json({ errors: ['invalid'] }, 401));

		await expect(panelAuth.verifyPanelLogin('owner@example.com', 'wrong')).resolves.toBeNull();
	});

	it('throws UNAVAILABLE when the panel rate-limits login', async () => {
		stubFetch(() => json({}, 429));

		await expect(panelAuth.verifyPanelLogin('owner@example.com', 'secret')).rejects.toMatchObject({
			name: 'PanelAuthError',
			code: 'UNAVAILABLE',
		});
	});

	it('returns null without fetching when panel auth is disabled (mock adapter)', async () => {
		await settings.updateSettings({ 'panel.adapter': 'mock' });
		stubFetch(() => json({ user: { uuid: 'p-1', email: 'o@e.com' } }));

		await expect(panelAuth.verifyPanelLogin('owner@example.com', 'secret')).resolves.toBeNull();
		expect(calls).toHaveLength(0);

		await settings.updateSettings({ 'panel.adapter': 'calagopus' });
	});
});

describe('panel account linking', () => {
	it('links an identity and resolves owner lookups both ways', async () => {
		await panelAuth.linkPanelAccount('user-1', {
			id: 'p-1',
			email: 'owner@example.com',
			username: 'owner',
		});

		expect(await panelAuth.getPanelUserId('user-1')).toBe('p-1');
		expect(await panelAuth.getPanelAccountOwner('p-1')).toBe('user-1');
		expect(await panelAuth.getPanelAccount('user-1')).toEqual({
			panelUserId: 'p-1',
			panelEmail: 'owner@example.com',
		});
	});

	it('refuses to link the same panel account to a different user', async () => {
		await expect(
			panelAuth.linkPanelAccount('user-2', {
				id: 'p-1',
				email: 'owner@example.com',
				username: 'owner',
			}),
		).rejects.toThrow();
		expect(await panelAuth.getPanelUserId('user-2')).toBeNull();
	});

	it('relinks the same user to a new panel identity', async () => {
		await panelAuth.linkPanelAccount('user-1', {
			id: 'p-9',
			email: 'new@example.com',
			username: 'newname',
		});

		expect(await panelAuth.getPanelUserId('user-1')).toBe('p-9');
		expect(await panelAuth.getPanelAccountOwner('p-1')).toBeNull();
		expect(await panelAuth.getPanelAccountOwner('p-9')).toBe('user-1');
	});
});

describe('resetPanelPassword', () => {
	it('patches the password of an existing panel user found by email', async () => {
		stubFetch((url, init) => {
			if (url.pathname === '/api/admin/users' && init?.method !== 'POST') {
				return json({
					users: {
						data: [{ uuid: 'p-7', email: 'reset@example.com', username: 'resetter' }],
					},
				});
			}
			if (url.pathname === '/api/admin/users/p-7' && init?.method === 'PATCH') {
				return json({});
			}
			return json({}, 404);
		});

		await expect(
			panelAuth.resetPanelPassword('Reset User', 'reset@example.com', 'new-secret-1'),
		).resolves.toEqual({ id: 'p-7', email: 'reset@example.com', username: 'resetter' });

		const patch = calls.find((call) => call.pathname === '/api/admin/users/p-7');
		expect(patch?.body).toEqual({ password: 'new-secret-1' });
	});

	it('creates the panel account when none exists for the email', async () => {
		stubFetch((url, init) => {
			if (url.pathname === '/api/admin/users' && init?.method !== 'POST') {
				return json({ users: { data: [], total: 0 } });
			}
			if (url.pathname === '/api/admin/users' && init?.method === 'POST') {
				return json({ user: { uuid: 'p-new', email: 'fresh@example.com', username: 'fresh' } });
			}
			return json({}, 404);
		});

		await expect(
			panelAuth.resetPanelPassword('Fresh User', 'fresh@example.com', 'new-secret-2'),
		).resolves.toEqual({ id: 'p-new', email: 'fresh@example.com', username: 'fresh' });

		const create = calls.find(
			(call) => call.pathname === '/api/admin/users' && call.body !== null,
		);
		expect(create?.body).toMatchObject({ email: 'fresh@example.com', password: 'new-secret-2' });
	});
});
