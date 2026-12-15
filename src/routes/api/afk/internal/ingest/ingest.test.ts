import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type IngestModule = typeof import('./+server.ts');
type TokenModule = typeof import('#lib/server/afk/token.ts');

const SECRET = 'ingest-test-secret-32-characters!!';

let POST: IngestModule['POST'];
let token: TokenModule;

const signedRequest = (body: string, options: { staleMs?: number; secret?: string } = {}) => {
	const timestamp = Date.now() - (options.staleMs ?? 0);
	const signature = token.signInternalRequest(options.secret ?? SECRET, timestamp, body);

	return new Request('http://localhost/api/afk/internal/ingest', {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-afk-timestamp': String(timestamp),
			'x-afk-signature': signature.signature,
		},
		body,
	});
};

const invoke = async (request: Request) => {
	const response = await POST({ request } as never);
	return { response, body: (await response.json()) as Record<string, unknown> };
};

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-afk-ingest-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = SECRET;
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

	token = await import('#lib/server/afk/token.ts');
	({ POST } = await import('./+server.ts'));
});

describe('AFK internal ingest handler', () => {
	const startBody = JSON.stringify({
		userId: 'user-1',
		sessionId: 'sess-1',
		kind: 'start',
		seq: 0,
	});

	it('accepts a correctly signed start request', async () => {
		const { response, body } = await invoke(signedRequest(startBody));

		expect(response.status).toBe(200);
		expect(body).toMatchObject({ state: expect.any(Object), config: expect.any(Object) });
	});

	it('accepts an identical replayed request inside the timestamp window', async () => {
		const first = await invoke(signedRequest(startBody));
		const second = await invoke(signedRequest(startBody));

		expect(first.response.status).toBe(200);
		expect(second.response.status).toBe(200);
	});

	it('rejects a bad signature', async () => {
		const { response, body } = await invoke(
			signedRequest(startBody, { secret: 'wrong-secret-wrong-secret-32ch' }),
		);

		expect(response.status).toBe(401);
		expect(body).toEqual({ error: 'Invalid gateway signature.' });
	});

	it('rejects a stale timestamp even with a valid signature', async () => {
		const { response } = await invoke(signedRequest(startBody, { staleMs: 120_000 }));

		expect(response.status).toBe(401);
	});

	it('rejects signed payloads with an unknown kind', async () => {
		const body = JSON.stringify({ userId: 'user-1', sessionId: 'sess-1', kind: 'bogus', seq: 0 });
		const { response } = await invoke(signedRequest(body));

		expect(response.status).toBe(400);
	});

	it('rejects oversized bodies', async () => {
		const { response } = await invoke(signedRequest('x'.repeat(17_000)));

		expect(response.status).toBe(413);
	});
});
