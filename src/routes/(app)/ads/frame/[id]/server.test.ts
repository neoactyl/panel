import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { GET } from "./+server.ts";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-ads-"));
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

describe("ad frame GET", () => {
	it("requires sign-in", async () => {
		await expect(GET({ locals: {}, params: { id: "ad-1" } } as never)).rejects.toMatchObject({
			status: 401
		});
	});

	it("404s for unknown ad slots", async () => {
		await expect(
			GET({ locals: { user: { id: "user-1" } }, params: { id: "missing" } } as never)
		).rejects.toMatchObject({ status: 404 });
	});
});
