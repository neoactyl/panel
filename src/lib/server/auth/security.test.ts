import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDatabase } from "#lib/server/test-db.ts";

type SecurityModule = typeof import("./security.ts");
type LogsModule = typeof import("#lib/server/system/logs.ts");

let security: SecurityModule;
let flushLogs: LogsModule['flushLogs'];

beforeAll(async () => {
	await setupTestDatabase("neoactyl-security-");

	security = await import("./security.ts");
	({ flushLogs } = await import("#lib/server/system/logs.ts"));
});

describe("login lockout", () => {
	it("locks an IP out after repeated failures and clears on success", async () => {
		const ip = "203.0.113.10";

		await expect(security.assertLoginAllowed(ip)).resolves.toBeUndefined();

		for (let i = 0; i < 10; i++) {
			security.recordLoginFailure(ip, "victim@example.com");
		}
		await flushLogs();

		await expect(security.assertLoginAllowed(ip)).rejects.toMatchObject({
			code: "LOGIN_LOCKED"
		});

		security.clearLoginFailures(ip);
		await flushLogs();
		await expect(security.assertLoginAllowed(ip)).resolves.toBeUndefined();
	});

	it("tracks IPs independently", async () => {
		const ip = "203.0.113.11";
		security.recordLoginFailure(ip, "victim@example.com");
		await expect(security.assertLoginAllowed(ip)).resolves.toBeUndefined();
		await expect(security.assertLoginAllowed("203.0.113.12")).resolves.toBeUndefined();
	});
});
