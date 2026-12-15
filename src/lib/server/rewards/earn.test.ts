import { beforeAll, describe, expect, it } from 'vitest';
import { setupTestDatabase } from '#lib/server/test-db.ts';

type EarnModule = typeof import('./earn.ts');
type CreditsModule = typeof import('#lib/server/billing/credits.ts');
type Setup = Awaited<ReturnType<typeof setupTestDatabase>>;
type Sql = Setup['sql'];
type Db = Setup['db'];

let earn: EarnModule;
let credits: CreditsModule;
let db: Db;
let sql: Sql;

const insertUser = async (id: string) => {
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES (${id}, ${id}, ${`${id}@example.com`})`,
	);
};

beforeAll(async () => {
	({ db, sql } = await setupTestDatabase('neoactyl-earn-'));

	earn = await import('./earn.ts');
	credits = await import('#lib/server/billing/credits.ts');
});

describe('vouchers', () => {
	it('credits once per user and rejects a second redemption', async () => {
		await insertUser('voucher-user');
		await earn.createVoucher({ code: 'TEST100X', credits: 100, enabled: true });

		const redeemed = await earn.redeemVoucher('voucher-user', 'test100x');
		expect(redeemed.credits).toBe(100);
		expect(await credits.getCreditBalance('voucher-user')).toBe(100);

		await expect(earn.redeemVoucher('voucher-user', 'TEST100X')).rejects.toMatchObject({
			code: 'ALREADY_REDEEMED',
		});
		expect(await credits.getCreditBalance('voucher-user')).toBe(100);
	});

	it('rejects exhausted single-use codes for other users', async () => {
		await insertUser('exhaust-a');
		await insertUser('exhaust-b');
		await earn.createVoucher({ code: 'SINGLE01', credits: 50, maxUses: 1, enabled: true });

		await earn.redeemVoucher('exhaust-a', 'SINGLE01');
		expect(await credits.getCreditBalance('exhaust-a')).toBe(50);

		await expect(earn.redeemVoucher('exhaust-b', 'SINGLE01')).rejects.toMatchObject({
			code: 'EXHAUSTED',
		});
		expect(await credits.getCreditBalance('exhaust-b')).toBe(0);
	});

	it('rejects expired codes', async () => {
		await insertUser('expired-user');
		await earn.createVoucher({
			code: 'EXPIRED1',
			credits: 500,
			expiresAt: new Date(Date.now() - 60_000).toISOString(),
			enabled: true,
		});

		await expect(earn.redeemVoucher('expired-user', 'EXPIRED1')).rejects.toMatchObject({
			code: 'EXPIRED',
		});
		expect(await credits.getCreditBalance('expired-user')).toBe(0);
	});
});

describe('giftCredits', () => {
	it('rejects self-gifts and moves credits between users', async () => {
		await insertUser('gift-from');
		await insertUser('gift-to');
		await credits.addCredits({
			userId: 'gift-from',
			kind: 'admin_grant',
			amount: 100,
			reference: 'earn-test-gift-grant',
		});

		await expect(earn.giftCredits('gift-from', 'gift-from', 10)).rejects.toMatchObject({
			code: 'INVALID',
		});

		await earn.giftCredits('gift-from', 'gift-to', 30);

		expect(await credits.getCreditBalance('gift-from')).toBe(70);
		expect(await credits.getCreditBalance('gift-to')).toBe(30);
	});
});

describe('earn tasks', () => {
	it('credits exactly once on claim, then enforces cooldown on restart', async () => {
		await insertUser('earner-1');
		const task = await earn.createEarnTask({
			title: 'Direct task',
			url: 'https://example.com/task',
			provider: 'direct',
			reward: 25,
			cooldownHours: 24,
			minSeconds: 0,
			enabled: true,
		});
		if (!task) throw new Error('earn task was not created');

		await earn.startEarnTask('earner-1', task.id);
		const claimed = await earn.claimEarnTask('earner-1', task.id);
		expect(claimed.reward).toBe(25);
		expect(await credits.getCreditBalance('earner-1')).toBe(25);

		await expect(earn.claimEarnTask('earner-1', task.id)).rejects.toMatchObject({
			code: 'NOT_FOUND',
		});
		await expect(earn.startEarnTask('earner-1', task.id)).rejects.toMatchObject({
			code: 'COOLDOWN',
		});
		expect(await credits.getCreditBalance('earner-1')).toBe(25);
	});

	it('rejects Linkvertise tasks while no publisher is configured', async () => {
		await expect(
			earn.createEarnTask({ title: 'LV task', url: '', provider: 'linkvertise' }),
		).rejects.toMatchObject({ code: 'INVALID' });
	});
});
