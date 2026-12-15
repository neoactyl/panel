import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { load } from "./+layout.server.ts";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-app-layout-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;

	const { db } = await import("#lib/server/db/index.ts");
	const { sql } = await import("drizzle-orm");
	await db.run(sql`CREATE TABLE IF NOT EXISTS user (
		id TEXT PRIMARY KEY NOT NULL,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE,
		email_verified INTEGER NOT NULL DEFAULT 0,
		role TEXT,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(
		sql`INSERT INTO user (id, name, email, role) VALUES ('user-1', 'Test User', 'test@example.com', 'user')`
	);

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();
});

describe("app layout load", () => {
	it("redirects anonymous visitors to login", async () => {
		await expect(load({ locals: {} } as never)).rejects.toMatchObject({
			status: 302,
			location: "/auth/login"
		});
	});

	it("returns shell data for a signed-in user", async () => {
		const result = (await load({
			locals: {
				session: { id: "s1" },
				user: { id: "user-1", role: "user" },
				panelUserId: undefined
			}
		} as never)) as unknown as { isAdmin: boolean; branding: { name: string }; credits: number; soundEnabled: boolean; appBlueprint: { pages: Array<{ id: string }> } };

		expect(result.isAdmin).toBe(false);
		expect(result.branding.name).toBe("Neoactyl");
		expect(result.credits).toBe(0);
		expect(result.soundEnabled).toBe(true);
		expect(result.appBlueprint.pages.map((page) => page.id)).toEqual(["blueprint-app"]);
	});
});
