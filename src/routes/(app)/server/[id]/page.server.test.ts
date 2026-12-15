import { describe, expect, it } from "vitest";
import { load } from "./+page.server.ts";

describe("server index load", () => {
	it("redirects to the console", () => {
		try {
			load({ params: { id: "srv-9" } } as never);
			expect.unreachable();
		} catch (cause) {
			expect(cause).toMatchObject({ status: 307, location: "/server/srv-9/console" });
		}
	});
});
