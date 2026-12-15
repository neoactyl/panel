import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

type EarnModule = typeof import('./earn.ts');
type CreditsModule = typeof import('#lib/server/billing/credits.ts');

let earn: EarnModule;
let credits: CreditsModule;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-earn-'));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET = 'test-secret-that-is-longer-than-32-characters';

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
		sql`INSERT INTO user (id, name, email) VALUES
			('user-1', 'Test User', 'one@example.com'),
			('user-2', 'Second User', 'two@example.com')`,
	);

	const { ensureOperationalSchema } = await import('#lib/server/db/bootstrap.ts');
	await ensureOperationalSchema();

	const { loadSettings } = await import('#lib/server/config/settings.ts');
	await loadSettings(true);

	earn = await import('./earn.ts');
	credits = await import('#lib/server/billing/credits.ts');
});

describe('vouchers', () => {
	it('credits once per user and rejects a second redemption', async () => {
		await earn.createVoucher({ code: 'TEST100X', credits: 100, enabled: true });

		const redeemed = await earn.redeemVoucher('user-1', 'test100x');
		expect(redeemed.credits).toBe(100);
		expect(await credits.getCreditBalance('user-1')).toBe(100);

		await expect(earn.redeemVoucher('user-1', 'TEST100X')).rejects.toMatchObject({
			code: 'ALREADY_REDEEMED',
		});
		expect(await credits.getCreditBalance('user-1')).toBe(100);
	});

	it('rejects exhausted single-use codes for other users', async () => {
		await earn.createVoucher({ code: 'SINGLE01', credits: 50, maxUses: 1, enabled: true });

		await earn.redeemVoucher('user-1', 'SINGLE01');
		expect(await credits.getCreditBalance('user-1')).toBe(150);

		await expect(earn.redeemVoucher('user-2', 'SINGLE01')).rejects.toMatchObject({
			code: 'EXHAUSTED',
		});
		expect(await credits.getCreditBalance('user-2')).toBe(0);
	});

	it('rejects expired codes', async () => {
		await earn.createVoucher({
			code: 'EXPIRED1',
			credits: 500,
			expiresAt: new Date(Date.now() - 60_000).toISOString(),
			enabled: true,
		});

		await expect(earn.redeemVoucher('user-2', 'EXPIRED1')).rejects.toMatchObject({
			code: 'EXPIRED',
		});
		expect(await credits.getCreditBalance('user-2')).toBe(0);
	});
});

describe('giftCredits', () => {
	it('rejects self-gifts and moves credits between users', async () => {
		await expect(earn.giftCredits('user-1', 'user-1', 10)).rejects.toMatchObject({
			code: 'INVALID',
		});

		await earn.giftCredits('user-1', 'user-2', 30);

		expect(await credits.getCreditBalance('user-1')).toBe(120);
		expect(await credits.getCreditBalance('user-2')).toBe(30);
	});
});

describe('earn tasks', () => {
	it('credits exactly once on claim, then enforces cooldown on restart', async () => {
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

		await earn.startEarnTask('user-1', task.id);
		const claimed = await earn.claimEarnTask('user-1', task.id);
		expect(claimed.reward).toBe(25);
		expect(await credits.getCreditBalance('user-1')).toBe(145);

		await expect(earn.claimEarnTask('user-1', task.id)).rejects.toMatchObject({
			code: 'NOT_FOUND',
		});
		await expect(earn.startEarnTask('user-1', task.id)).rejects.toMatchObject({
			code: 'COOLDOWN',
		});
		expect(await credits.getCreditBalance('user-1')).toBe(145);
	});

	it('rejects Linkvertise tasks while no publisher is configured', async () => {
		await expect(
			earn.createEarnTask({ title: 'LV task', url: '', provider: 'linkvertise' }),
		).rejects.toMatchObject({ code: 'INVALID' });
	});
});
