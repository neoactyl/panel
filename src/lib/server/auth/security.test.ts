import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

type SecurityModule = typeof import("./security.ts");

let security: SecurityModule;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-security-"));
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

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();

	security = await import("./security.ts");
});

describe("login lockout", () => {
	it("locks an IP out after repeated failures and clears on success", async () => {
		const ip = "203.0.113.10";

		await expect(security.assertLoginAllowed(ip)).resolves.toBeUndefined();

		for (let i = 0; i < 10; i++) {
			security.recordLoginFailure(ip, "victim@example.com");
		}
		await new Promise((resolve) => setTimeout(resolve, 400));

		await expect(security.assertLoginAllowed(ip)).rejects.toMatchObject({
			code: "LOGIN_LOCKED"
		});

		security.clearLoginFailures(ip);
		await new Promise((resolve) => setTimeout(resolve, 400));
		await expect(security.assertLoginAllowed(ip)).resolves.toBeUndefined();
	});

	it("tracks IPs independently", async () => {
		const ip = "203.0.113.11";
		security.recordLoginFailure(ip, "victim@example.com");
		await expect(security.assertLoginAllowed(ip)).resolves.toBeUndefined();
		await expect(security.assertLoginAllowed("203.0.113.12")).resolves.toBeUndefined();
	});
});
