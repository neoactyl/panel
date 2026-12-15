import { describe, expect, it } from "vitest";
import { load } from "./+layout.server.ts";

describe("admin layout load", () => {
	it("rejects non-admins with 403", async () => {
		await expect(load({ locals: { user: { id: "u1", role: "user" } } } as never)).rejects.toMatchObject({
			status: 403
		});
		await expect(load({ locals: {} } as never)).rejects.toMatchObject({ status: 403 });
	});

	it("allows admins", async () => {
		await expect(
			load({ locals: { user: { id: "u1", role: "admin" } } } as never)
		).resolves.toBeUndefined();
	});
});
