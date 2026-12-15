import { afterEach, describe, expect, it, vi } from "vitest";
import {
	FetchTimeoutError,
	fetchWithTimeout,
	readResponseBytesCapped,
	readResponseTextCapped,
} from "./http.ts";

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

describe("capped response readers", () => {
	const tooLarge = () => new Error("too large");
	const streamOf = (...chunks: string[]) =>
		new ReadableStream<Uint8Array>({
			start(controller) {
				for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
				controller.close();
			},
		});

	it("reads streamed bytes at or under the cap", async () => {
		const bytes = await readResponseBytesCapped(new Response(streamOf("ab", "cd")), 4, tooLarge);
		expect(new TextDecoder().decode(bytes)).toBe("abcd");
	});

	it("rejects streamed bodies that exceed the cap mid-read", async () => {
		await expect(
			readResponseBytesCapped(new Response(streamOf("ab", "cd")), 3, tooLarge),
		).rejects.toThrow("too large");
	});

	it("rejects declared content-length over the cap without reading", async () => {
		const response = new Response(streamOf("ab"), {
			headers: { "content-length": "999" },
		});
		await expect(readResponseBytesCapped(response, 4, tooLarge)).rejects.toThrow("too large");
	});

	it("decodes the text variant on top of the bytes reader", async () => {
		const text = await readResponseTextCapped(new Response(streamOf("hé", "llo")), 16, tooLarge);
		expect(text).toBe("héllo");
		await expect(
			readResponseTextCapped(new Response(streamOf("abcdef")), 3, tooLarge),
		).rejects.toThrow("too large");
	});
});
