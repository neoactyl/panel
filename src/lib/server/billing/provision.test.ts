import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

type CreditModule = typeof import('./credits.ts');
type ProvisionModule = typeof import('./provision.ts');
type MockModule = typeof import('#lib/server/panel/mock.ts');
type Db = typeof import('#lib/server/db/index.ts').db;
type OpsModule = typeof import('#lib/server/db/operational-schema.ts');

let credits: CreditModule;
let provision: ProvisionModule;
let MockAdapter: MockModule['MockAdapter'];
let db: Db;
let ops: OpsModule;

type ProvisionParams = Parameters<ProvisionModule['provisionServer']>[0];

const provisionParams = (overrides: Partial<ProvisionParams> = {}): ProvisionParams => ({
	adapter: new MockAdapter(),
	userId: 'user-1',
	server: { name: 'Provisioned', cpu: 100, ram: 1024, disk: 2048 },
	cost: 0,
	chargeKind: 'server_create',
	reference: `provision-test:${crypto.randomUUID()}`,
	chargeDescription: 'Provision test',
	billing: null,
	refundDescription: 'Refund for a failed provision test',
	...overrides,
});

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-provision-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-longer-than-32-characters';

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
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`,
	);

	const { ensureOperationalSchema } = await import('#lib/server/db/bootstrap.ts');
	await ensureOperationalSchema();

	credits = await import('./credits.ts');
	provision = await import('./provision.ts');
	({ MockAdapter } = await import('#lib/server/panel/mock.ts'));
	ops = await import('#lib/server/db/operational-schema.ts');

	const { loadSettings } = await import('#lib/server/config/settings.ts');
	await loadSettings(true);

	await credits.addCredits({
		userId: 'user-1',
		kind: 'admin_grant',
		amount: 100,
		reference: 'provision-test-grant',
	});
});

describe('provisionServer', () => {
	it('fails at the charge stage without creating a server', async () => {
		const result = await provision.provisionServer(
			provisionParams({ cost: 500 }),
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.stage).toBe('charge');
			expect(result.cause).toMatchObject({ code: 'INSUFFICIENT_CREDITS' });
		}
		expect(await credits.getCreditBalance('user-1')).toBe(100);
	});

	it('charges, creates, and writes billing on success', async () => {
		const result = await provision.provisionServer(
			provisionParams({
				cost: 40,
				billing: {
					storefrontItemId: null,
					baseRenewalPrice: 25,
					renewalPrice: 25,
					intervalDays: 30,
					autoRenew: false,
				},
			}),
		);

		expect(result.ok).toBe(true);
		if (!result.ok) throw new Error('expected success');
		expect(result.server.name).toBe('Provisioned');
		expect(await credits.getCreditBalance('user-1')).toBe(60);

		const billing = await db
			.select()
			.from(ops.serverBilling)
			.where(eq(ops.serverBilling.serverId, result.server.id))
			.get();
		expect(billing?.renewalPrice).toBe(25);
		expect(billing?.status).toBe('active');
	});

	it('refunds and reverts the quota grant when creation fails', async () => {
		const { AdapterError } = await import('#lib/adapter/sdk.ts');
		const { getEffectiveQuota } = await import('#lib/server/quota/user.ts');

		class FailingAdapter extends MockAdapter {
			override async createServer(): Promise<never> {
				throw new AdapterError('No node available.', 'VALIDATION');
			}
		}

		const quotaBefore = await getEffectiveQuota('user-1');

		const result = await provision.provisionServer(
			provisionParams({
				adapter: new FailingAdapter(),
				cost: 30,
				quotaGrant: { cpu: 50, memory: 512, disk: 1024 },
			}),
		);

		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.stage).toBe('create');
			expect(result.cause).toMatchObject({ code: 'VALIDATION' });
		}
		expect(await credits.getCreditBalance('user-1')).toBe(60);

		const quotaAfter = await getEffectiveQuota('user-1');
		expect(quotaAfter.cpu).toBe(quotaBefore.cpu);
		expect(quotaAfter.memory).toBe(quotaBefore.memory);
		expect(quotaAfter.disk).toBe(quotaBefore.disk);
	});
});
