import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Shared temp-database bootstrap for DB-backed suites: points
 * DATABASE_URL at a fresh temp file, creates the user/settings
 * tables the operational bootstrap assumes, seeds users, runs the
 * operational schema, and loads settings. Modules under test must
 * be imported afterwards (dynamic import) so they see the env.
 */
export const setupTestDatabase = async (
	prefix: string,
	seedUsers: Array<{ id: string; name: string; email: string }> = [],
) => {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`;
	process.env.BETTER_AUTH_SECRET ??= 'test-secret-that-is-longer-than-32-characters';

	const { db } = await import('#lib/server/db/index.ts');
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
	await db.run(sql`CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);

	for (const user of seedUsers) {
		await db.run(
			sql`INSERT INTO user (id, name, email) VALUES (${user.id}, ${user.name}, ${user.email})`,
		);
	}

	const { ensureOperationalSchema } = await import('#lib/server/db/bootstrap.ts');
	await ensureOperationalSchema();

	const { loadSettings } = await import('#lib/server/config/settings.ts');
	await loadSettings(true);

	return { db, sql };
};
