import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { load } from "./+layout.server.ts";

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-layout-"));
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
});

const callLoad = (pathname: string, user?: unknown) =>
	load({
		locals: { user },
		url: new URL(`http://localhost${pathname}`)
	} as never);

describe("root layout load", () => {
	it("redirects to setup while no admin exists", async () => {
		await expect(callLoad("/dashboard")).rejects.toMatchObject({
			status: 307,
			location: "/setup"
		});
	});

	it("serves public settings on auth routes before setup completes", async () => {
		const result = (await callLoad("/auth/login")) as unknown as { isAdmin: boolean; branding: { name: string }; soundEnabled: boolean };
		expect(result.isAdmin).toBe(false);
		expect(result.branding.name).toBe("Neoactyl");
		expect(result.soundEnabled).toBe(true);
	});

	it("marks admins from the session user", async () => {
		const result = (await callLoad("/auth/login", { id: "u1", role: "admin" })) as unknown as { isAdmin: boolean };
		expect(result.isAdmin).toBe(true);
	});
});
