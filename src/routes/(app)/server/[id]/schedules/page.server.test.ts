import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { load } from "./+page.server.ts";

const SAMPLE_SERVER_ID = "a1f9c3e2-1d4b-4b8a-9c77-0e5d2f6a1b30";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-route-"));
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

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();
});

describe("schedules load", () => {
	it("returns the seeded schedules for a mock server", async () => {
		const result = (await load({
			params: { id: SAMPLE_SERVER_ID },
			locals: { user: { id: "user-1" }, panelUserId: undefined }
		} as never)) as unknown as { schedules: unknown[] };

		expect(Array.isArray(result.schedules)).toBe(true);
	});

	it("propagates non-unsupported adapter errors", async () => {
		await expect(
			load({
				params: { id: "no-such-server" },
				locals: { user: { id: "user-1" }, panelUserId: undefined }
			} as never)
		).rejects.toThrow();
	});
});
