import { afterEach, describe, expect, it, vi } from "vitest";
import { FetchTimeoutError, fetchWithTimeout } from "./http.ts";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("fetchWithTimeout", () => {
	it("returns the response when fetch settles in time", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("ok", { status: 200 }))
		);

		const response = await fetchWithTimeout("https://example.com", {}, 1000);
		expect(response.status).toBe(200);
		expect(await response.text()).toBe("ok");
	});

	it("throws FetchTimeoutError when the request exceeds the timeout", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(new DOMException("Aborted", "AbortError"))
					);
				})
			)
		);

		await expect(fetchWithTimeout("https://example.com", {}, 20)).rejects.toBeInstanceOf(
			FetchTimeoutError
		);
	});

	it("preserves the abort cause on the FetchTimeoutError", async () => {
		const abortError = new DOMException("Aborted", "AbortError");
		vi.stubGlobal(
			"fetch",
			vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () => reject(abortError));
				})
			)
		);

		const error = await fetchWithTimeout("https://example.com", {}, 20).catch(
			(cause: unknown) => cause
		);
		expect(error).toBeInstanceOf(FetchTimeoutError);
		expect((error as FetchTimeoutError).cause).toBe(abortError);
	});

	it("propagates non-timeout fetch failures unchanged", async () => {
		const failure = new Error("connection refused");
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw failure;
			})
		);

		await expect(fetchWithTimeout("https://example.com", {}, 1000)).rejects.toBe(failure);
	});
});
