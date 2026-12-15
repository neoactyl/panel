import { describe, expect, it } from "vitest";
import type { Server } from "#lib/adapter/sdk.ts";
import {
	maxServersPerUser,
	remainingResources,
	requestedResources,
	resourceTotals
} from "./resources.ts";

const server = (cpu: number, memory: number, disk: number): Server =>
	({
		cpu: { used: 0, limit: cpu },
		memory: { used: 0, limit: memory },
		disk: { used: 0, limit: disk }
	}) as Server;

describe("resourceTotals", () => {
	it("sums limits across servers", () => {
		expect(resourceTotals([server(100, 1024, 2048), server(50, 512, 1024)])).toEqual({
			cpu: 150,
			memory: 1536,
			disk: 3072
		});
		expect(resourceTotals([])).toEqual({ cpu: 0, memory: 0, disk: 0 });
	});
});

describe("requestedResources", () => {
	it("falls back to configured defaults when fields are omitted", () => {
		expect(requestedResources({} as never)).toEqual({
			cpu: 100,
			memory: 2048,
			disk: 10240
		});
	});

	it("uses explicit input values", () => {
		expect(requestedResources({ cpu: 200, ram: 4096, disk: 8192 } as never)).toEqual({
			cpu: 200,
			memory: 4096,
			disk: 8192
		});
	});
});

describe("remainingResources", () => {
	it("subtracts used totals from the quota and clamps at zero", () => {
		const quota = { cpu: 400, memory: 8192, disk: 51200, maxDatabases: 0, maxAllocations: 0 };
		expect(remainingResources([server(100, 1024, 2048)], quota)).toEqual({
			cpu: 300,
			memory: 7168,
			disk: 49152
		});
		expect(remainingResources([server(9999, 99999, 999999)], quota)).toEqual({
			cpu: 0,
			memory: 0,
			disk: 0
		});
	});
});

describe("maxServersPerUser", () => {
	it("reads the configured default (0 = unlimited)", () => {
		expect(maxServersPerUser()).toBe(0);
	});
});
