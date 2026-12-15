import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { load } from "./+page.server.ts";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-servers-"));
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

const locals = { session: { id: "s1" }, user: { id: "user-1" }, panelUserId: undefined };

describe("server list load", () => {
	it("redirects anonymous visitors to login", async () => {
		await expect(
			load({ locals: {}, url: new URL("http://localhost/server") } as never)
		).rejects.toMatchObject({ status: 302, location: "/auth/login" });
	});

	it("redirects ?create=1 to server creation", async () => {
		await expect(
			load({ locals, url: new URL("http://localhost/server?create=1") } as never)
		).rejects.toMatchObject({ status: 307, location: "/server/create" });
	});

	it("lists mock servers with billing rows ensured", async () => {
		const result = (await load({
			locals,
			url: new URL("http://localhost/server")
		} as never)) as unknown as { servers: unknown[]; allowCreate: boolean; billings: unknown[] };

		expect(result.servers.length).toBeGreaterThan(0);
		expect(result.allowCreate).toBe(true);
		expect(result.billings).toHaveLength(result.servers.length);
	});
});
