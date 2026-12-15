import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("$app/env", () => ({ building: false }));
vi.mock("$app/env/private", () => ({ ...process.env }));

type TopupModule = typeof import("./topup.ts");

let topup: TopupModule;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-topup-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
	process.env.ORIGIN = "http://localhost:3000";
	process.env.BETTER_AUTH_URL = "http://localhost:3000";
	process.env.BETTER_AUTH_SECRET = "test-secret-that-is-longer-than-32-characters";
	process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
	process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";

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
	await db.run(sql`CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();

	const settings = await import("#lib/server/config/settings.ts");
	await settings.loadSettings(true);
	await settings.updateSettings({ "credits.allowPurchase": "true" });

	topup = await import("./topup.ts");
});

describe("resolveTopupQuote", () => {
	it("quotes a custom credit amount at the configured per-credit price", async () => {
		const quote = await topup.resolveTopupQuote({ credits: 1000 });
		expect(quote).toMatchObject({ optionId: null, credits: 1000, amountCents: 1000 });
	});

	it("rejects amounts below the configured minimum", async () => {
		await expect(topup.resolveTopupQuote({ credits: 10 })).rejects.toMatchObject({
			code: "INVALID_AMOUNT"
		});
	});

	it("rejects amounts above the configured maximum", async () => {
		await expect(topup.resolveTopupQuote({ credits: 100001 })).rejects.toMatchObject({
			code: "INVALID_AMOUNT"
		});
	});

	it("rejects non-integer amounts", async () => {
		await expect(topup.resolveTopupQuote({ credits: 12.5 })).rejects.toMatchObject({
			code: "INVALID_AMOUNT"
		});
	});

	it("quotes a stored topup option and rejects unknown ones", async () => {
		const created = await topup.createCreditTopupOption({
			label: "Starter",
			credits: 500,
			priceCents: 250,
			description: "",
			sortOrder: 0,
			enabled: true
		});

		const quote = await topup.resolveTopupQuote({ optionId: created.id });
		expect(quote).toMatchObject({ optionId: created.id, credits: 500, amountCents: 250 });

		await expect(topup.resolveTopupQuote({ optionId: "does-not-exist" })).rejects.toMatchObject({
			code: "INVALID_OPTION"
		});
	});
});

describe("formatTopupPrice", () => {
	it("formats cents as a decimal price with currency", () => {
		expect(topup.formatTopupPrice(1234, "usd")).toContain("12.34");
		expect(topup.formatTopupPrice(50, "eur")).toContain("0.50");
	});
});
