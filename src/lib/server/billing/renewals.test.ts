import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

type BillingModule = typeof import('./billing.ts');
type Db = typeof import('#lib/server/db/index.ts').db;
type ServerBillingTable = typeof import('#lib/server/db/operational-schema.ts').serverBilling;

let billing: BillingModule;
let db: Db;
let serverBilling: ServerBillingTable;

const DAY = 24 * 60 * 60 * 1000;

const getRow = async (serverId: string) =>
	db.select().from(serverBilling).where(eq(serverBilling.serverId, serverId)).get();

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-renewals-'));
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

	const ops = await import('#lib/server/db/operational-schema.ts');
	serverBilling = ops.serverBilling;

	const now = Date.now();
	const base = {
		userId: 'user-1',
		storefrontItemId: null,
		intervalDays: 30,
		baseRenewalPrice: 0,
		renewalPrice: 0,
		autoRenew: false
	};
	await db
		.insert(serverBilling)
		.values([
			{ ...base, serverId: 'active-free-due', nextRenewalAt: new Date(now - DAY), status: 'active' },
			{
				...base,
				serverId: 'active-free-future',
				nextRenewalAt: new Date(now + 10 * DAY),
				status: 'active'
			},
			{
				...base,
				serverId: 'active-paid-due',
				renewalPrice: 50,
				nextRenewalAt: new Date(now - DAY),
				status: 'active'
			},
			{
				...base,
				serverId: 'suspended-free',
				nextRenewalAt: new Date(now - DAY),
				suspendedAt: new Date(now - DAY),
				deleteAt: new Date(now + 7 * DAY),
				status: 'suspended'
			},
			{
				...base,
				serverId: 'suspended-paid-manual',
				renewalPrice: 50,
				nextRenewalAt: new Date(now - DAY),
				suspendedAt: new Date(now - DAY),
				deleteAt: new Date(now + 7 * DAY),
				lastNotifiedAt: new Date(now - 2 * 60 * 60 * 1000),
				status: 'suspended'
			},
			{
				...base,
				serverId: 'suspended-expired',
				nextRenewalAt: new Date(now - 10 * DAY),
				suspendedAt: new Date(now - 10 * DAY),
				deleteAt: new Date(now - DAY),
				status: 'suspended'
			}
		])
		.run();

	billing = await import('./billing.ts');

	const credits = await import('./credits.ts');
	await credits.addCredits({
		userId: 'user-1',
		kind: 'admin_grant',
		amount: 100,
		reference: 'renewals-test-grant',
	});
});

describe('runRenewals', () => {
	it('dispatches suspended and active billings to their renewal paths', async () => {
		const result = await billing.runRenewals();
		expect(result).toEqual({ processed: 6, renewed: 2, suspended: 1, deleted: 1 });

		const renewedFree = await getRow('active-free-due');
		expect(renewedFree?.status).toBe('active');
		expect(renewedFree?.lastRenewedAt).not.toBeNull();
		expect(renewedFree && renewedFree.nextRenewalAt.getTime()).toBeGreaterThan(Date.now());

		const futureFree = await getRow('active-free-future');
		expect(futureFree?.lastRenewedAt).toBeNull();

		const suspendedPaid = await getRow('active-paid-due');
		expect(suspendedPaid?.status).toBe('suspended');
		expect(suspendedPaid?.suspendedAt).not.toBeNull();
		expect(suspendedPaid?.deleteAt).not.toBeNull();

		const reactivated = await getRow('suspended-free');
		expect(reactivated?.status).toBe('active');
		expect(reactivated?.suspendedAt).toBeNull();
		expect(reactivated?.deleteAt).toBeNull();
		expect(reactivated?.lastRenewedAt).not.toBeNull();

		const manualSuspended = await getRow('suspended-paid-manual');
		expect(manualSuspended?.status).toBe('suspended');
		expect(manualSuspended?.lastRenewedAt).toBeNull();

		const expired = await getRow('suspended-expired');
		expect(expired?.status).toBe('deleted');
	});

	it('leaves billings beyond the renewal horizon untouched', async () => {
		const farFuture = new Date(Date.now() + 40 * DAY);
		await db
			.insert(serverBilling)
			.values({
				serverId: 'active-free-distant',
				userId: 'user-1',
				storefrontItemId: null,
				intervalDays: 30,
				baseRenewalPrice: 0,
				renewalPrice: 0,
				nextRenewalAt: farFuture,
				autoRenew: false,
				status: 'active'
			})
			.run();

		const result = await billing.runRenewals();
		expect(result.renewed).toBe(0);

		const distant = await getRow('active-free-distant');
		expect(distant?.lastRenewedAt).toBeNull();
		expect(distant?.nextRenewalAt.getTime()).toBe(farFuture.getTime());
	});

	it('charges a paid auto-renew exactly once', async () => {
		const credits = await import('./credits.ts');
		await db
			.insert(serverBilling)
			.values({
				serverId: 'active-paid-auto',
				userId: 'user-1',
				storefrontItemId: null,
				intervalDays: 30,
				baseRenewalPrice: 50,
				renewalPrice: 50,
				nextRenewalAt: new Date(Date.now() - DAY),
				autoRenew: true,
				status: 'active',
			})
			.run();

		const first = await billing.runRenewals();
		expect(first.renewed).toBe(1);
		expect(await credits.getCreditBalance('user-1')).toBe(50);

		const charged = await getRow('active-paid-auto');
		expect(charged?.status).toBe('active');
		expect(charged?.lastRenewedAt).not.toBeNull();
		expect(charged && charged.nextRenewalAt.getTime()).toBeGreaterThan(Date.now());

		const second = await billing.runRenewals();
		expect(second.renewed).toBe(0);
		expect(await credits.getCreditBalance('user-1')).toBe(50);
	});

	it('suspends then deletes a paid billing that cannot be charged', async () => {
		await db
			.insert(serverBilling)
			.values({
				serverId: 'active-paid-insufficient',
				userId: 'user-1',
				storefrontItemId: null,
				intervalDays: 30,
				baseRenewalPrice: 500,
				renewalPrice: 500,
				nextRenewalAt: new Date(Date.now() - DAY),
				autoRenew: true,
				status: 'active',
			})
			.run();

		const suspendedRun = await billing.runRenewals();
		expect(suspendedRun.suspended).toBe(1);

		const suspended = await getRow('active-paid-insufficient');
		expect(suspended?.status).toBe('suspended');
		expect(suspended?.deleteAt).not.toBeNull();

		await db
			.update(serverBilling)
			.set({ deleteAt: new Date(Date.now() - DAY) })
			.where(eq(serverBilling.serverId, 'active-paid-insufficient'))
			.run();

		const deletedRun = await billing.runRenewals();
		expect(deletedRun.deleted).toBe(1);
		expect((await getRow('active-paid-insufficient'))?.status).toBe('deleted');
	});
});
