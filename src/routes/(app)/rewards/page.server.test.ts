import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("$app/env", () => ({ building: true }));
vi.mock("$app/env/private", () => ({}));

import { load } from "./+page.server.ts";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-rewards-"));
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
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`
	);

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();
});

describe("rewards load", () => {
	it("returns enabled flags, empty tasks, and zero balance for a new user", async () => {
		const result = (await load({
			locals: { user: { id: "user-1" } },
			url: new URL("http://localhost/rewards")
		} as never)) as unknown as { tasks: unknown[]; balance: number; verified: boolean; currency: string };

		expect(result.tasks).toEqual([]);
		expect(result.balance).toBe(0);
		expect(result.verified).toBe(false);
		expect(result.currency).toBe("credits");
	});

	it("reflects the verified query flag", async () => {
		const result = (await load({
			locals: { user: { id: "user-1" } },
			url: new URL("http://localhost/rewards?verified=1")
		} as never)) as unknown as { verified: boolean };

		expect(result.verified).toBe(true);
	});
});
