import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type SessionModule = typeof import('./+server.ts');

let POST: SessionModule['POST'];

const invoke = async (
	user: { id: string } | null,
	origin: string | null,
	ip = '203.0.113.9',
) => {
	const headers: Record<string, string> = { 'user-agent': 'session-test-agent' };
	if (origin) headers.origin = origin;

	const request = new Request('http://localhost:3462/api/afk/session', {
		method: 'POST',
		headers,
	});

	const response = await POST({
		locals: { user },
		request,
		url: new URL('http://localhost:3462/api/afk/session'),
		getClientAddress: () => ip,
	} as never);

	return { response, body: (await response.json()) as Record<string, unknown> };
};

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-afk-session-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = 'session-test-secret-32-characters!!';
	process.env.ORIGIN = 'http://localhost:3462';

	const { db } = await import('#lib/server/db/index.ts');
	const { sql } = await import('drizzle-orm');
	await db.run(sql`CREATE TABLE IF NOT EXISTS user (
		id TEXT PRIMARY KEY NOT NULL,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE,
		email_verified INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(sql`CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`,
	);

	const { ensureOperationalSchema } = await import('#lib/server/db/bootstrap.ts');
	await ensureOperationalSchema();

	const { loadSettings } = await import('#lib/server/config/settings.ts');
	await loadSettings(true);

	({ POST } = await import('./+server.ts'));
});

describe('AFK session handler', () => {
	it('rejects anonymous requests', async () => {
		const { response, body } = await invoke(null, 'http://localhost:3462');

		expect(response.status).toBe(401);
		expect(body).toEqual({ error: 'Sign in to start an AFK session.' });
	});

	it('rejects cross-origin requests', async () => {
		const { response, body } = await invoke({ id: 'user-1' }, 'https://evil.example.com');

		expect(response.status).toBe(403);
		expect(body).toEqual({ error: 'This request came from an unexpected origin.' });
	});

	it('issues a ticket for same-origin requests', async () => {
		const { response, body } = await invoke({ id: 'user-1' }, 'http://localhost:3462');

		expect(response.status).toBe(200);
		expect(body.wsUrl).toContain('/api/afk/ws?ticket=');
	});

	it('issues a ticket when no origin header is present', async () => {
		const { response, body } = await invoke({ id: 'user-1' }, null, '203.0.113.10');

		expect(response.status).toBe(200);
		expect(body.wsUrl).toContain('/api/afk/ws?ticket=');
	});
});
