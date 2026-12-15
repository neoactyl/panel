export const PANEL_TIMEOUT_MS = 30_000;

export class FetchTimeoutError extends Error {
	constructor(timeoutMs: number, cause?: unknown) {
		super(`The panel did not respond within ${Math.round(timeoutMs / 1000)} seconds.`, { cause });
		this.name = 'FetchTimeoutError';
	}
}

export const fetchWithTimeout = async (
	input: RequestInfo | URL,
	init: RequestInit = {},
	timeoutMs = PANEL_TIMEOUT_MS,
): Promise<Response> => {
	const controller = new AbortController();
	const source = init.signal;
	let timedOut = false;

	const forwardAbort = () => controller.abort(source?.reason);
	if (source) {
		if (source.aborted) forwardAbort();
		else source.addEventListener('abort', forwardAbort, { once: true });
	}

	const timer = setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, timeoutMs);

	try {
		return await fetch(input, { ...init, signal: controller.signal });
	} catch (cause) {
		if (timedOut) throw new FetchTimeoutError(timeoutMs, cause);
		throw cause;
	} finally {
		clearTimeout(timer);
		source?.removeEventListener('abort', forwardAbort);
	}
};

export const readResponseBytesCapped = async (
	response: Response,
	maxBytes: number,
	createError: () => Error,
): Promise<Uint8Array> => {
	const declared = Number(response.headers.get('content-length') ?? 0);
	if (declared > maxBytes) throw createError();

	const reader = response.body?.getReader();
	if (!reader) {
		const body = await response.arrayBuffer();
		if (body.byteLength > maxBytes) throw createError();
		return new Uint8Array(body);
	}

	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel().catch(() => undefined);
			throw createError();
		}
		chunks.push(value);
	}

	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
};

export const readResponseTextCapped = async (
	response: Response,
	maxBytes: number,
	createError: () => Error,
): Promise<string> =>
	new TextDecoder().decode(await readResponseBytesCapped(response, maxBytes, createError));
