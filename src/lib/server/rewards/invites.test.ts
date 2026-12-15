import { describe, expect, it } from "vitest";
import { snowflakeCreatedAt } from "./invites.ts";

const DISCORD_EPOCH = 1420070400000n;

const snowflakeAt = (ms: number) => (((BigInt(ms) - DISCORD_EPOCH) << 22n) | 123n).toString();

describe("snowflakeCreatedAt", () => {
	it("decodes the creation timestamp from a Discord snowflake", () => {
		const ms = Date.UTC(2026, 0, 15, 12, 30, 0);
		expect(snowflakeCreatedAt(snowflakeAt(ms))?.getTime()).toBe(ms);
	});

	it("rejects malformed ids", () => {
		expect(snowflakeCreatedAt("abc")).toBeNull();
		expect(snowflakeCreatedAt("123")).toBeNull();
		expect(snowflakeCreatedAt("")).toBeNull();
		expect(snowflakeCreatedAt("1234567890123456789012345")).toBeNull();
	});
});
