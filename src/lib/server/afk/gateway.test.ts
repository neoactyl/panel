import { randomUUID } from 'node:crypto';
import { createServer, type Server as HttpServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ ...process.env }));

type GatewayModule = typeof import('./gateway.ts');
type ServiceModule = typeof import('./service.ts');
type TokenModule = typeof import('./token.ts');
type ConfigModule = typeof import('./config.ts');
type CreditsModule = typeof import('#lib/server/billing/credits.ts');
type SettingsModule = typeof import('#lib/server/config/settings.ts');

const SECRET = 'gateway-test-secret-32-characters!!';

let gateway: GatewayModule;
let service: ServiceModule;
let token: TokenModule;
let afkConfig: ConfigModule;
let credits: CreditsModule;
let settings: SettingsModule;

let httpServer: HttpServer;
let port: number;
let afkGateway: ReturnType<GatewayModule['attachAfkGateway']>;

type ServerMessage = {
	type: string;
	reason?: string;
	eligibleSeconds?: number;
	awarded?: number;
	[key: string]: unknown;
};

const waitForMessage = async (
	messages: ServerMessage[],
	predicate: (message: ServerMessage) => boolean,
	timeoutMs = 10_000,
): Promise<ServerMessage> => {
	const deadline = Date.now() + timeoutMs;

	for (;;) {
		const found = messages.find(predicate);
		if (found) return found;
		if (Date.now() > deadline) {
			throw new Error(
				`Timed out waiting for message; received: ${JSON.stringify(messages)}`,
			);
		}
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
};

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-afk-gateway-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = SECRET;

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
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`,
	);
	await db.run(sql`CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);

	const { ensureOperationalSchema } = await import('#lib/server/db/bootstrap.ts');
	await ensureOperationalSchema();

	settings = await import('#lib/server/config/settings.ts');
	await settings.loadSettings(true);
	await settings.updateSettings({
		'afk.enabled': 'true',
		'credits.enabled': 'true',
		'credits.allowEarn': 'true',
		'afk.coinsPerMinute': '10',
		'afk.dailyCapMinutes': '600',
		'afk.minimumPayoutMinutes': '1',
		'afk.heartbeatSeconds': '5',
		'afk.minHeartbeatGapSeconds': '2',
		'afk.maxHeartbeatGapSeconds': '600',
		'afk.requireVisible': 'false',
		'afk.requireFocus': 'false',
		'afk.requireInteraction': 'false',
		'afk.challengeEnabled': 'false',
		'afk.sessionTicketSeconds': '600',
	});

	service = await import('./service.ts');
	token = await import('./token.ts');
	gateway = await import('./gateway.ts');
	afkConfig = await import('./config.ts');
	credits = await import('#lib/server/billing/credits.ts');

	httpServer = createServer(async (request, response) => {
		if (request.url !== token.AFK_INGEST_PATH || request.method !== 'POST') {
			response.writeHead(404).end();
			return;
		}

		const chunks: Buffer[] = [];
		for await (const chunk of request) chunks.push(chunk as Buffer);

		try {
			const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
			const result = await service.ingestAfkProgress(body);
			response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
		} catch (cause) {
			response.writeHead(500, { 'content-type': 'application/json' }).end(
				JSON.stringify({ error: cause instanceof Error ? cause.message : 'ingest failed' }),
			);
		}
	});

	await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
	const address = httpServer.address();
	if (!address || typeof address === 'string') throw new Error('test server has no port');
	port = address.port;

	afkGateway = gateway.attachAfkGateway(httpServer, {
		secret: SECRET,
		internalUrl: `http://127.0.0.1:${port}${token.AFK_INGEST_PATH}`,
	});
});

afterAll(async () => {
	vi.useRealTimers();
	await afkGateway?.close();
	httpServer?.closeAllConnections();
	await Promise.race([
		new Promise<void>((resolve) => httpServer?.close(() => resolve())),
		new Promise((resolve) => setTimeout(resolve, 2_000)),
	]);
});

describe('AFK gateway live path', () => {
	it('connects with a signed ticket, accrues beats, and pays out once at the minimum block', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));

		const ticket = token.signAfkTicket(SECRET, {
			v: 1,
			uid: 'user-1',
			sid: randomUUID(),
			iat: Date.now(),
			exp: Date.now() + 600_000,
			nonce: randomUUID(),
		});

		const socket = new WebSocket(
			`ws://127.0.0.1:${port}${token.AFK_WS_PATH}?ticket=${encodeURIComponent(ticket)}`,
		);
		const messages: ServerMessage[] = [];
		socket.on('message', (data) => {
			messages.push(JSON.parse(data.toString()) as ServerMessage);
		});

		try {
			await waitForMessage(messages, (message) => message.type === 'hello');

			const beat = (seq: number) =>
				socket.send(
					JSON.stringify({ type: 'heartbeat', seq, visible: true, focused: true, interactions: 0 }),
				);

			beat(1);
			const starting = await waitForMessage(messages, (message) => message.reason === 'starting');
			expect(starting.type).toBe('tick');

			vi.setSystemTime(Date.now() + 30_000);
			beat(2);
			const accrued = await waitForMessage(
				messages,
				(message) => message.type === 'tick' && message.eligibleSeconds === 30,
			);
			expect(accrued.awarded).toBe(0);
			expect(await credits.getCreditBalance('user-1')).toBe(0);

			vi.setSystemTime(Date.now() + 35_000);
			beat(3);
			const payout = await waitForMessage(
				messages,
				(message) => message.type === 'tick' && (message.awarded ?? 0) > 0,
			);
			expect(payout.awarded).toBe(10);
			expect(await credits.getCreditBalance('user-1')).toBe(10);

			socket.send(JSON.stringify({ type: 'pause' }));
			await waitForMessage(messages, (message) => message.type === 'paused');

			vi.setSystemTime(Date.now() + 65_000);
			beat(4);
			const paused = await waitForMessage(messages, (message) => message.reason === 'paused');
			expect(paused.type).toBe('tick');
			expect(await credits.getCreditBalance('user-1')).toBe(10);
		} finally {
			socket.close();
		}
	});
});

describe('readAfkConfig clamping', () => {
	it('clamps seeded settings into their documented ranges', async () => {
		await settings.updateSettings({
			'afk.heartbeatSeconds': '1000',
			'afk.minHeartbeatGapSeconds': '500',
			'afk.maxHeartbeatGapSeconds': '10',
			'afk.challengeMinSeconds': '5',
			'afk.challengeMaxSeconds': '3',
			'afk.dayResetHourUtc': '99',
			'afk.minimumPayoutMinutes': '0',
			'afk.sessionTicketSeconds': '9999',
		});

		const config = afkConfig.readAfkConfig();

		expect(config.heartbeatSeconds).toBe(120);
		expect(config.minHeartbeatGapSeconds).toBe(119);
		expect(config.maxHeartbeatGapSeconds).toBe(120);
		expect(config.challengeMinSeconds).toBe(10);
		expect(config.challengeMaxSeconds).toBe(10);
		expect(config.dayResetHourUtc).toBe(23);
		expect(config.minimumPayoutMinutes).toBe(1);
		expect(config.sessionTicketSeconds).toBe(600);
	});
});
