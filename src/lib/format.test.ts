import { describe, expect, it } from "vitest";
import {
	formatBytes,
	formatDateOrDash,
	formatDuration,
	formatMegabytes,
	formatPrice,
	initials
} from "./format.ts";

describe("formatBytes", () => {
	it("formats bytes, kilobytes, megabytes, and gigabytes", () => {
		expect(formatBytes(512)).toBe("512 B");
		expect(formatBytes(1536)).toBe("1.5 KB");
		expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
		expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe("2.00 GB");
	});

	it("renders null as a dash", () => {
		expect(formatBytes(null)).toBe("—");
	});
});

describe("formatMegabytes", () => {
	it("converts MB to a one-decimal GB value", () => {
		expect(formatMegabytes(2048)).toBe("2.0 GB");
		expect(formatMegabytes(512)).toBe("0.5 GB");
	});
});

describe("formatDuration", () => {
	it("formats sub-hour and multi-hour durations", () => {
		expect(formatDuration(1500)).toBe("25m");
		expect(formatDuration(3900)).toBe("1h 5m");
	});
});

describe("formatPrice", () => {
	it("formats cents in the requested currency", () => {
		expect(formatPrice(1234, "USD")).toContain("12.34");
		expect(formatPrice("99", "eur")).toContain("0.99");
	});
});

describe("formatDateOrDash", () => {
	it("renders a dash for missing values", () => {
		expect(formatDateOrDash(null)).toBe("—");
		expect(formatDateOrDash(undefined)).toBe("—");
		expect(formatDateOrDash(new Date("2026-01-01T00:00:00Z"))).not.toBe("—");
	});
});

describe("initials", () => {
	it("builds initials from the first words", () => {
		expect(initials("Ada Lovelace")).toBe("AL");
		expect(initials("ada byron lovelace king", 3)).toBe("ABL");
		expect(initials("  single  ")).toBe("S");
	});
});
