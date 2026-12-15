import { Buffer } from "node:buffer";
import { AdapterError, type PanelErrorCode } from "#lib/adapter/sdk.ts";
import { fetchWithTimeout } from "#lib/http.ts";

export function errorForStatus(status: number): PanelErrorCode {
	if (status === 401 || status === 403) return "UNAUTHORIZED";
	if (status === 404) return "NOT_FOUND";
	if (status === 400 || status === 422) return "VALIDATION";
	if (status === 429) return "RATE_LIMITED";
	return "UNKNOWN";
}

export const parentPath = (path: string): string => {
	const trimmed = path.replace(/\/+$/, "");
	const index = trimmed.lastIndexOf("/");
	return index <= 0 ? "/" : trimmed.slice(0, index);
};

export const basenamePath = (path: string): string =>
	path.replace(/\/+$/, "").split("/").pop() ?? path;

export async function fetchBytesCapped(
	url: string,
	maxBytes: number,
	label = "file"
): Promise<Uint8Array> {
	let download: Response;

	try {
		download = await fetchWithTimeout(url, {}, 60_000);
	} catch {
		throw new AdapterError(`Unable to download the ${label}`, "NETWORK");
	}

	if (!download.ok) {
		throw new AdapterError(
			`The ${label} source returned ${download.status}`,
			errorForStatus(download.status),
			download.status
		);
	}

	const tooLarge = () =>
		new AdapterError(
			`${label.charAt(0).toUpperCase()}${label.slice(1)} files larger than ${Math.round(maxBytes / (1024 * 1024))} MB are not supported`,
			"VALIDATION"
		);

	const declaredLength = Number(download.headers.get("content-length") ?? 0);
	if (declaredLength > maxBytes) {
		throw tooLarge();
	}

	const reader = download.body?.getReader();
	if (!reader) {
		const body = await download.arrayBuffer();
		if (body.byteLength > maxBytes) {
			throw tooLarge();
		}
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
			throw tooLarge();
		}
		chunks.push(value);
	}

	return new Uint8Array(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))));
}
