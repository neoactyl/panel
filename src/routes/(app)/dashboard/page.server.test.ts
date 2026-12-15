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
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-dashboard-"));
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

describe("dashboard load", () => {
	it("redirects anonymous visitors to login", async () => {
		await expect(load({ locals: {} } as never)).rejects.toMatchObject({
			status: 302,
			location: "/auth/login"
		});
	});

	it("returns servers and quota for a signed-in user on the mock adapter", async () => {
		const result = (await load({
			locals: { session: { id: "s1" }, user: { id: "user-1" }, panelUserId: undefined }
		} as never)) as unknown as { linked: boolean; panelLinkAvailable: boolean; servers: unknown[]; quota: { cpu: number } };

		expect(result.linked).toBe(true);
		expect(result.panelLinkAvailable).toBe(false);
		expect(result.servers.length).toBeGreaterThan(0);
		expect(result.quota.cpu).toBe(400);
	});
});
