import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

const stripeMocks = vi.hoisted(() => ({
	create: vi.fn(),
	retrieve: vi.fn(),
}));

vi.mock("stripe", () => ({
	default: class FakeStripe {
		checkout = {
			sessions: {
				create: stripeMocks.create,
				retrieve: stripeMocks.retrieve,
			},
		};
	}
}));

type TopupModule = typeof import("./topup.ts");
type CreditsModule = typeof import("./credits.ts");
type Db = typeof import("#lib/server/db/index.ts").db;
type Sql = typeof import("drizzle-orm").sql;

let topup: TopupModule;
let credits: CreditsModule;
let db: Db;
let sql: Sql;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-topup-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
	process.env.ORIGIN = "http://localhost:3000";
	process.env.BETTER_AUTH_URL = "http://localhost:3000";
	process.env.BETTER_AUTH_SECRET = "test-secret-that-is-longer-than-32-characters";
	process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
	process.env.STRIPE_WEBHOOK_SECRET = "whsec_dummy";

	({ db } = await import("#lib/server/db/index.ts"));
	({ sql } = await import("drizzle-orm"));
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
	credits = await import("./credits.ts");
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

describe("Stripe checkout fulfilment", () => {
	const paidSession = (overrides: Record<string, unknown> = {}) => ({
		id: "cs_paid",
		mode: "payment",
		payment_status: "paid",
		amount_total: 1000,
		currency: "usd",
		payment_intent: "pi_1",
		metadata: {
			kind: "credit_topup",
			userId: "buyer-1",
			credits: "1000",
			amountCents: "1000",
			optionId: "",
		},
		...overrides,
	});

	beforeAll(async () => {
		await db.run(
			sql`INSERT INTO user (id, name, email) VALUES
				('buyer-1', 'Buyer One', 'buyer1@example.com'),
				('buyer-2', 'Buyer Two', 'buyer2@example.com')`,
		);
	});

	it("credits a paid session exactly once across repeated application", async () => {
		const first = await topup.applyPaidCheckoutSession(paidSession() as never);
		expect(first).toMatchObject({ applied: true, credits: 1000, balance: 1000, pending: false });

		const second = await topup.applyPaidCheckoutSession(paidSession() as never);
		expect(second).toMatchObject({ applied: false, credits: 1000, balance: 1000 });
		expect(await credits.getCreditBalance("buyer-1")).toBe(1000);
	});

	it("rejects fulfilment for a foreign expected user", async () => {
		await expect(
			topup.applyPaidCheckoutSession(paidSession({ id: "cs_foreign" }) as never, "buyer-2"),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(await credits.getCreditBalance("buyer-1")).toBe(1000);
	});

	it("rejects sessions whose paid amount does not match the quote", async () => {
		const result = await topup.applyPaidCheckoutSession(
			paidSession({ id: "cs_mismatch", amount_total: 999 }) as never,
		);

		expect(result).toEqual({ applied: false, credits: 0, balance: null, pending: false });
		expect(await credits.getCreditBalance("buyer-1")).toBe(1000);
	});

	it("reports unpaid sessions as pending without crediting", async () => {
		const result = await topup.applyPaidCheckoutSession(
			paidSession({ id: "cs_unpaid", payment_status: "unpaid" }) as never,
		);

		expect(result).toEqual({ applied: false, credits: 0, balance: null, pending: true });
		expect(await credits.getCreditBalance("buyer-1")).toBe(1000);
	});

	it("fulfils async payment success events and ignores duplicate webhook deliveries", async () => {
		const eventFor = (session: unknown, type: string) =>
			({ type, data: { object: session } }) as never;

		await topup.handleStripeEvent(
			eventFor(paidSession({ id: "cs_async", payment_status: "unpaid" }), "checkout.session.completed"),
		);
		expect(await credits.getCreditBalance("buyer-1")).toBe(1000);

		await topup.handleStripeEvent(
			eventFor(paidSession({ id: "cs_async" }), "checkout.session.async_payment_succeeded"),
		);
		expect(await credits.getCreditBalance("buyer-1")).toBe(2000);

		await topup.handleStripeEvent(
			eventFor(paidSession({ id: "cs_async" }), "checkout.session.async_payment_succeeded"),
		);
		expect(await credits.getCreditBalance("buyer-1")).toBe(2000);
	});

	it("fulfils by session id through the Stripe client boundary exactly once", async () => {
		stripeMocks.retrieve.mockResolvedValue(paidSession({ id: "cs_retrieved", payment_status: "paid" }));

		const first = await topup.fulfillTopupSession("cs_retrieved", "buyer-1");
		expect(first).toMatchObject({ applied: true, balance: 3000 });

		const second = await topup.fulfillTopupSession("cs_retrieved", "buyer-1");
		expect(second.applied).toBe(false);
		expect(await credits.getCreditBalance("buyer-1")).toBe(3000);
	});

	it("creates checkout sessions with quote metadata on the wire", async () => {
		stripeMocks.create.mockResolvedValue({ id: "cs_created", url: "https://checkout.stripe.com/x" });

		const quote = await topup.resolveTopupQuote({ credits: 1000 });
		const session = await topup.createCreditCheckoutSession({
			userId: "buyer-1",
			email: "buyer1@example.com",
			quote,
			origin: "http://localhost:3462",
		});

		expect(session).toEqual({ id: "cs_created", url: "https://checkout.stripe.com/x" });

		const params = stripeMocks.create.mock.calls[0]?.[0] as Record<string, unknown>;
		expect(params).toMatchObject({
			mode: "payment",
			client_reference_id: "buyer-1",
			customer_email: "buyer1@example.com",
			metadata: {
				kind: "credit_topup",
				userId: "buyer-1",
				credits: "1000",
				amountCents: "1000",
			},
		});
		expect(params.success_url).toContain("session_id={CHECKOUT_SESSION_ID}");
	});
});
