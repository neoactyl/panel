import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

type CreditsModule = typeof import("./credits.ts");

let credits: CreditsModule;
let cleanup: (() => Promise<void>) | undefined;

type CreditEntryInput = Parameters<CreditsModule["addCredits"]>[0];

const entry = (overrides: Omit<CreditEntryInput, "userId" | "kind">): CreditEntryInput => ({
	userId: "user-1",
	kind: "admin_grant",
	...overrides
});

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-credits-"));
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

	credits = await import("./credits.ts");
});

afterAll(async () => {
	await cleanup?.();
});

describe("credit ledger", () => {
	it("grants credits once per reference and reports the balance", async () => {
		const first = await credits.addCredits(entry({ amount: 100, reference: "grant-1" }));
		expect(first).toEqual({ applied: true, balance: 100 });

		const duplicate = await credits.addCredits(entry({ amount: 100, reference: "grant-1" }));
		expect(duplicate).toEqual({ applied: false, balance: 100 });
	});

	it("rejects non-positive amounts", async () => {
		await expect(credits.addCredits(entry({ amount: 0, reference: "bad-0" }))).rejects.toMatchObject({
			code: "INVALID_AMOUNT"
		});
		await expect(credits.spendCredits(entry({ amount: -5, reference: "bad-neg" }))).rejects.toMatchObject({
			code: "INVALID_AMOUNT"
		});
	});

	it("refuses overspends and leaves the reference retryable", async () => {
		await expect(
			credits.spendCredits(entry({ amount: 150, reference: "spend-1" }))
		).rejects.toMatchObject({ code: "INSUFFICIENT_CREDITS" });
		expect(await credits.getCreditBalance("user-1")).toBe(100);

		const retry = await credits.spendCredits(entry({ amount: 40, reference: "spend-1" }));
		expect(retry).toEqual({ applied: true, balance: 60 });
	});

	it("applies a concurrent duplicate reference exactly once", async () => {
		await credits.addCredits(entry({ amount: 100, reference: "grant-2" }));

		const results = await Promise.allSettled(
			Array.from({ length: 8 }, () =>
				credits.spendCredits(entry({ amount: 30, reference: "race-1" }))
			)
		);

		const applied = results.filter(
			(result) => result.status === "fulfilled" && result.value.applied
		);
		expect(applied).toHaveLength(1);
		expect(await credits.getCreditBalance("user-1")).toBe(130);
	});
});
