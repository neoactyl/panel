import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("$app/server", () => ({
	getRequestEvent: () => {
		throw new Error("not in a request");
	}
}));
vi.mock("$app/env", () => ({ building: true }));
vi.mock("$app/env/private", () => ({}));

import { load } from "./+page.server.ts";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-invite-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;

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
	await db.run(sql`CREATE TABLE IF NOT EXISTS account (
		id TEXT PRIMARY KEY NOT NULL,
		account_id TEXT NOT NULL,
		provider_id TEXT NOT NULL,
		user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`
	);

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();
});

describe("invite load", () => {
	it("creates a referral profile and reports zeroed stats for a new user", async () => {
		const result = (await load({
			locals: { user: { id: "user-1" } }
		} as never)) as unknown as { enabled: boolean; stats: { total: number; code: string }; rewards: { coins: number }; inviteUrl: string };

		expect(result.enabled).toBe(true);
		expect(result.stats.total).toBe(0);
		expect(result.stats.code).toHaveLength(8);
		expect(result.rewards.coins).toBe(0);
		expect(result.inviteUrl).toBe("");
	});
});
