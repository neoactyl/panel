import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { actions } from './+page.server.ts';

type Db = typeof import('#lib/server/db/index.ts').db;
type SchemaModule = typeof import('#lib/server/db/auth.schema.ts');
let db: Db;
let schema: SchemaModule;

const adminLocals = (id: string) => ({ user: { id, role: 'admin' } }) as never;

const insertUser = async (id: string, role: string) => {
	await db
		.insert(schema.user)
		.values({ id, name: id, email: `${id}@example.com`, role })
		.run();
};

const getUser = async (id: string) =>
	db.select().from(schema.user).where(eq(schema.user.id, id)).get();

const post = (fields: Record<string, string>) =>
	new Request('http://localhost/admin/users', {
		method: 'POST',
		body: new URLSearchParams(fields),
	});

const resultText = (result: unknown) => JSON.stringify(result ?? '');

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-admin-users-'));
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
		image TEXT,
		role TEXT,
		banned INTEGER DEFAULT 0,
		ban_reason TEXT,
		ban_expires INTEGER,
		stripe_customer_id TEXT,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(sql`CREATE TABLE IF NOT EXISTS session (
		id TEXT PRIMARY KEY NOT NULL,
		expires_at INTEGER NOT NULL DEFAULT 0,
		token TEXT NOT NULL UNIQUE,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0,
		ip_address TEXT,
		user_agent TEXT,
		user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
		impersonated_by TEXT
	)`);

	const { ensureOperationalSchema } = await import('#lib/server/db/bootstrap.ts');
	await ensureOperationalSchema();

	schema = await import('#lib/server/db/auth.schema.ts');

	await insertUser('admin-1', 'admin');
	await insertUser('plain-1', 'user');
});

describe('admin users actions', () => {
	it('refuses role demotion, ban, and deletion of the acting admin', async () => {
		const demote = await actions.role!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'admin-1', role: 'user' }),
		} as never);
		expect(resultText(demote)).toContain('You cannot remove your own administrator role');
		expect((await getUser('admin-1'))?.role).toBe('admin');

		const ban = await actions.ban!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'admin-1', banned: 'true' }),
		} as never);
		expect(resultText(ban)).toContain('You cannot ban your own account');
		expect((await getUser('admin-1'))?.banned).toBeFalsy();

		const remove = await actions.delete!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'admin-1' }),
		} as never);
		expect(resultText(remove)).toContain('You cannot delete your own account');
		expect(await getUser('admin-1')).toBeDefined();
	});

	it('refuses to ban an administrator target', async () => {
		await insertUser('admin-2', 'admin');

		const ban = await actions.ban!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'admin-2', banned: 'true' }),
		} as never);
		expect(resultText(ban)).toContain('Administrators cannot be banned');
		expect((await getUser('admin-2'))?.banned).toBeFalsy();
	});

	it('demotes another admin while one remains', async () => {
		const demote = await actions.role!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'admin-2', role: 'user' }),
		} as never);
		expect(resultText(demote)).toContain('Role updated');
		expect((await getUser('admin-2'))?.role).toBe('user');
	});

	it('bans a plain user and clears their sessions', async () => {
		await db
			.insert(schema.session)
			.values({
				id: 'sess-plain',
				token: 'tok-plain',
				userId: 'plain-1',
				expiresAt: new Date(Date.now() + 60_000),
			})
			.run();

		const ban = await actions.ban!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'plain-1', banned: 'true' }),
		} as never);
		expect(resultText(ban)).toContain('User banned');
		expect((await getUser('plain-1'))?.banned).toBe(true);

		const sessions = await db
			.select()
			.from(schema.session)
			.where(eq(schema.session.userId, 'plain-1'));
		expect(sessions).toHaveLength(0);
	});

	it('deletes a plain user', async () => {
		const remove = await actions.delete!({
			locals: adminLocals('admin-1'),
			request: post({ userId: 'plain-1' }),
		} as never);
		expect(resultText(remove)).toContain('User deleted');
		expect(await getUser('plain-1')).toBeUndefined();
	});
});
