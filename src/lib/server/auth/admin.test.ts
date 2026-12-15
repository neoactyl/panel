import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';

type AdminModule = typeof import('./admin.ts');
type Db = typeof import('#lib/server/db/index.ts').db;
type SchemaModule = typeof import('#lib/server/db/auth.schema.ts');

let admin: AdminModule;
let db: Db;
let schema: SchemaModule;

const localsFor = (user: { id: string; role: string | null } | null) =>
	({ user }) as never;

const insertUser = async (id: string, role: string | null) => {
	await db
		.insert(schema.user)
		.values({ id, name: id, email: `${id}@example.com`, role })
		.run();
};

const getUser = async (id: string) =>
	db.select().from(schema.user).where(eq(schema.user.id, id)).get();

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), 'neoactyl-admin-'));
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

	schema = await import('#lib/server/db/auth.schema.ts');
	admin = await import('./admin.ts');
});

describe('admin guards', () => {
	it('isAdmin recognizes only role-bearing admin objects', () => {
		expect(admin.isAdmin({ role: 'admin' })).toBe(true);
		expect(admin.isAdmin({ role: 'user' })).toBe(false);
		expect(admin.isAdmin(null)).toBe(false);
		expect(admin.isAdmin('admin')).toBe(false);
	});

	it('requireAdmin returns admins and throws 403 for everyone else', () => {
		const user = { id: 'a1', role: 'admin' };
		expect(admin.requireAdmin(localsFor(user))).toBe(user);

		for (const locals of [localsFor({ id: 'u1', role: 'user' }), localsFor(null)]) {
			try {
				admin.requireAdmin(locals);
				expect.unreachable();
			} catch (cause) {
				expect((cause as { status: number }).status).toBe(403);
			}
		}
	});

	it('requireUser throws 401 anonymously and returns signed-in users', () => {
		const user = { id: 'u1', role: 'user' };
		expect(admin.requireUser(localsFor(user))).toBe(user);

		try {
			admin.requireUser(localsFor(null));
			expect.unreachable();
		} catch (cause) {
			expect((cause as { status: number }).status).toBe(401);
		}
	});

	it('adminFailure yields a 403 form failure for non-admins and null for admins', () => {
		expect(admin.adminFailure(localsFor({ id: 'a1', role: 'admin' }))).toBeNull();

		const failure = admin.adminFailure(localsFor({ id: 'u1', role: 'user' })) as unknown as {
			status: number;
			data: { error: string };
		};
		expect(failure.status).toBe(403);
		expect(failure.data.error).toContain('Administrator access is required');
	});
});

describe('admin existence and role/ban/delete effects', () => {
	it('tracks whether any administrator exists', async () => {
		await insertUser('plain-1', 'user');
		expect(await admin.hasAdminUncached()).toBe(false);

		await insertUser('root-1', 'admin');
		admin.invalidateAdminCache();
		expect(await admin.hasAdminUncached()).toBe(true);
		expect(await admin.hasAdmin()).toBe(true);
	});

	it('setUserRole promotes and demotes', async () => {
		await admin.setUserRole('plain-1', 'admin');
		expect((await getUser('plain-1'))?.role).toBe('admin');

		await admin.setUserRole('plain-1', 'user');
		expect((await getUser('plain-1'))?.role).toBe('user');
	});

	it('banning clears sessions and records a reason; unbanning clears both', async () => {
		await db
			.insert(schema.session)
			.values({
				id: 'sess-1',
				token: 'tok-1',
				userId: 'plain-1',
				expiresAt: new Date(Date.now() + 60_000),
			})
			.run();

		await admin.setUserBanned('plain-1', true);
		const banned = await getUser('plain-1');
		expect(banned?.banned).toBe(true);
		expect(banned?.banReason).toBe('Banned by an administrator');

		const sessions = await db
			.select()
			.from(schema.session)
			.where(eq(schema.session.userId, 'plain-1'));
		expect(sessions).toHaveLength(0);

		await admin.setUserBanned('plain-1', false);
		const unbanned = await getUser('plain-1');
		expect(unbanned?.banned).toBe(false);
		expect(unbanned?.banReason).toBeNull();
	});

	it('deleteUser removes sessions and the user row', async () => {
		await insertUser('gone-1', 'user');
		await db
			.insert(schema.session)
			.values({
				id: 'sess-2',
				token: 'tok-2',
				userId: 'gone-1',
				expiresAt: new Date(Date.now() + 60_000),
			})
			.run();

		await admin.deleteUser('gone-1');

		expect(await getUser('gone-1')).toBeUndefined();
		const sessions = await db
			.select()
			.from(schema.session)
			.where(eq(schema.session.userId, 'gone-1'));
		expect(sessions).toHaveLength(0);
	});
});
