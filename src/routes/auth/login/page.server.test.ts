import { describe, expect, it, vi } from "vitest";

vi.mock("$app/server", () => ({
	getRequestEvent: () => {
		throw new Error("not in a request");
	}
}));
vi.mock("$app/env", () => ({ building: true }));
vi.mock("$app/env/private", () => ({}));
vi.mock("sveltekit-superforms/server", () => ({
	superValidate: async () => ({ valid: true, data: {}, errors: {} }),
	message: (form: unknown) => form
}));
vi.mock("sveltekit-superforms/adapters", () => ({
	zod4: () => ({})
}));

import { load } from "./+page.server.ts";

describe("login load", () => {
	it("redirects signed-in users home", async () => {
		await expect(load({ locals: { session: { id: "s1" } } } as never)).rejects.toMatchObject({
			status: 302,
			location: "/"
		});
	});

	it("provides login and discord forms to anonymous visitors", async () => {
		const result = (await load({ locals: {} } as never)) as unknown as {
			loginForm: unknown;
			discordForm: unknown;
		};
		expect(result.loginForm).toBeDefined();
		expect(result.discordForm).toBeDefined();
	});
});
