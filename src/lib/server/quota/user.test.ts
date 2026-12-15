import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

type QuotaModule = typeof import("./user.ts");

let quota: QuotaModule;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-quota-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
	process.env.BETTER_AUTH_SECRET = "test-secret-that-is-longer-than-32-characters";

	const { db } = await import("#lib/server/db/index.ts");
	const { sql } = await import("drizzle-orm");
	await db.run(sql`CREATE TABLE IF NOT EXISTS user (
		id TEXT PRIMARY KEY NOT NULL,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE,
		email_verified INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`
	);

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();

	quota = await import("./user.ts");
});

describe("effective quota", () => {
	it("returns global defaults when the user has no override row", async () => {
		const effective = await quota.getEffectiveQuota("user-1");
		expect(effective).toMatchObject({ cpu: 400, memory: 8192, disk: 51200, overridden: false });
	});

	it("applies grants on top of the defaults", async () => {
		await quota.addUserQuota("user-1", { cpu: 100, memory: 1024, maxServers: 2 });

		const effective = await quota.getEffectiveQuota("user-1");
		// maxServers stays 0 (unlimited) because the global default is unlimited.
		expect(effective).toMatchObject({ cpu: 500, memory: 9216, maxServers: 0, overridden: true });
	});

	it("accumulates repeated grants without losing earlier ones", async () => {
		await quota.addUserQuota("user-1", { cpu: 50, disk: 1000 });

		const effective = await quota.getEffectiveQuota("user-1");
		expect(effective).toMatchObject({ cpu: 550, memory: 9216, disk: 52200 });
	});

	it("never drives a quota below zero", async () => {
		await quota.addUserQuota("user-1", { cpu: -100000 });

		const effective = await quota.getEffectiveQuota("user-1");
		expect(effective.cpu).toBe(0);
	});
});
