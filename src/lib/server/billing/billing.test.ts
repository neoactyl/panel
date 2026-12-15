import { describe, expect, it } from "vitest";
import { formatCredits, getRenewalSettings } from "./billing.ts";

describe("formatCredits", () => {
	it("formats amounts with the configured currency by default", () => {
		expect(formatCredits(1234567)).toBe("1,234,567 Credits");
	});

	it("accepts an explicit currency", () => {
		expect(formatCredits(50, "coins")).toBe("50 coins");
	});
});

describe("getRenewalSettings", () => {
	it("reads documented defaults when nothing is configured", () => {
		const settings = getRenewalSettings();
		expect(settings.enabled).toBe(true);
		expect(settings.currency).toBe("Credits");
		expect(settings.intervalDays).toBe(30);
		expect(settings.defaultRenewalPrice).toBe(0);
	});
});
