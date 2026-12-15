import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

type DownloadModule = typeof import('./+server.ts');
type Db = typeof import('#lib/server/db/index.ts').db;
type OpsModule = typeof import('#lib/server/db/operational-schema.ts');

let GET: DownloadModule['GET'];
let db: Db;
let ops: OpsModule;

const calls: string[] = [];

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});

const stubFetch = () => {
	calls.length = 0;
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL) => {
			const url = new URL(String(input));
			calls.push(url.toString());

			if (url.pathname === '/api/application/servers/7') {
				return json({
					attributes: {
						id: 7,
						uuid: 'uuid-7',
						identifier: 'abc12345',
						name: 'Owned Server',
						description: '',
						status: null,
						suspended: false,
						user: 3,
						node: 2,
						allocation: 11,
						limits: { memory: 512, disk: 1024, cpu: 50, swap: 0, io: 500 },
						feature_limits: { databases: 0, allocations: 1, backups: 0 },
						container: { image: 'ghcr.io/pterodactyl/yolks:java_21' },
					},
				});
			}
			if (url.pathname === '/api/client/servers/abc12345/files/download') {
				return json({ attributes: { url: 'https://files.example.com/x' } });
			}
			if (url.origin === 'https://files.example.com') {
				return new Response('hello', { headers: { 'content-type': 'text/plain' } });
			}
			return json({ errors: [{ detail: 'Not found' }] }, 404);
		}),
	);
};

const invoke = async () =>
	GET({
		params: { id: '7' },
		locals: { session: { id: 's1' }, user: { id: 'user-1' }, panelUserId: null },
		url: new URL('http://localhost/api/servers/7/files/download?path=/home/container/notes.txt'),
	} as never);

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-download-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = 'download-test-secret-32-characters!!';
	process.env.ORIGIN = 'http://localhost:3462';

	const database = await import('#lib/server/db/index.ts');
	db = database.db;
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

	const settings = await import('#lib/server/config/settings.ts');
	await settings.loadSettings(true);
	await settings.updateSettings({
		'panel.adapter': 'pterodactyl',
		'panel.url': 'https://panel.example.com',
		'panel.token': 'ptla_application',
		'panel.clientToken': 'ptlc_client',
	});

	ops = await import('#lib/server/db/operational-schema.ts');
	({ GET } = await import('./+server.ts'));
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('file download ownership', () => {
	it('rejects a server the user does not own before any panel fetch', async () => {
		stubFetch();

		try {
			await invoke();
			expect.unreachable();
		} catch (cause) {
			expect((cause as { status: number }).status).toBe(404);
		}
		expect(calls).toHaveLength(0);
	});

	it('serves the file once the ownership row exists', async () => {
		await db
			.insert(ops.serverOwnership)
			.values({ serverId: '7', userId: 'user-1' })
			.run();
		stubFetch();

		const response = await invoke();

		expect(response.status).toBe(200);
		expect(response.headers.get('content-disposition')).toContain('notes.txt');
		await expect(response.text()).resolves.toBe('hello');
	});
});
