import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { isSecurePanelUrl } from "./settings.ts";

type SettingsModule = typeof import("./settings.ts");

let settings: SettingsModule;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-settings-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
	process.env.BETTER_AUTH_SECRET = "test-secret-that-is-longer-than-32-characters";
	process.env.SETTINGS_ENCRYPTION_KEY = "settings-test-key-32-characters!!!";

	const { db } = await import("#lib/server/db/index.ts");
	const { sql } = await import("drizzle-orm");
	await db.run(sql`CREATE TABLE IF NOT EXISTS settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);

	settings = await import("./settings.ts");
	await settings.loadSettings(true);
});

describe("isSecurePanelUrl", () => {
	it("allows https anywhere", () => {
		expect(isSecurePanelUrl("https://panel.example.com")).toBe(true);
	});

	it("allows http only on loopback hosts", () => {
		expect(isSecurePanelUrl("http://localhost:8080")).toBe(true);
		expect(isSecurePanelUrl("http://127.0.0.1:8080")).toBe(true);
		expect(isSecurePanelUrl("http://panel.example.com")).toBe(false);
		expect(isSecurePanelUrl("http://192.168.1.20:8080")).toBe(false);
	});

	it("rejects non-http schemes and garbage", () => {
		expect(isSecurePanelUrl("ftp://panel.example.com")).toBe(false);
		expect(isSecurePanelUrl("not a url")).toBe(false);
		expect(isSecurePanelUrl("")).toBe(false);
	});
});

describe("settings store", () => {
	it("uses documented defaults before any row exists", () => {
		expect(settings.getSetting("brand.name")).toBe("Neoactyl");
		expect(settings.getBool("auth.registration")).toBe(true);
		expect(settings.getNumber("quota.cpu")).toBe(400);
	});

	it("round-trips updates through the cache", async () => {
		await settings.updateSettings({ "brand.name": "Reloaded" });
		expect(settings.getSetting("brand.name")).toBe("Reloaded");
	});

	it("encrypts secret settings at rest", async () => {
		await settings.updateSettings({ "panel.token": "super-secret-token" });

		const { db } = await import("#lib/server/db/index.ts");
		const { settings: settingsTable } = await import("#lib/server/db/settings.ts");
		const { eq } = await import("drizzle-orm");
		const rows = await db
			.select()
			.from(settingsTable)
			.where(eq(settingsTable.key, "panel.token"));
		expect(rows[0]?.value).not.toContain("super-secret-token");
		expect(rows[0]?.value.startsWith("v2:")).toBe(true);

		await settings.loadSettings(true);
		expect(settings.getSetting("panel.token")).toBe("super-secret-token");
	});

	it("exposes legal links and derives the agreement requirement", async () => {
		expect(settings.getLegalLinks()).toEqual({ termsUrl: "", privacyUrl: "" });
		expect(settings.legalAgreementRequired()).toBe(false);

		await settings.updateSettings({
			"legal.termsUrl": "https://example.com/terms",
			"legal.privacyUrl": "/privacy",
		});
		expect(settings.getLegalLinks()).toEqual({
			termsUrl: "https://example.com/terms",
			privacyUrl: "/privacy",
		});
		expect(settings.legalAgreementRequired()).toBe(true);

		await settings.updateSettings({ "legal.termsUrl": "", "legal.privacyUrl": "" });
		expect(settings.legalAgreementRequired()).toBe(false);
	});

	it("ignores unknown setting keys", async () => {
		await settings.updateSettings({ "not.a.real.key": "x" } as never);
		expect(settings.getSetting("brand.name")).toBe("Reloaded");
	});
});
