import { AdapterError, FILES_ROOT, errorForStatus } from "#lib/adapter/sdk.ts";
import { fetchWithTimeout, readResponseBytesCapped } from "#lib/http.ts";

export const parentPath = (path: string): string => {
	const trimmed = path.replace(/\/+$/, "");
	const index = trimmed.lastIndexOf("/");
	return index <= 0 ? "/" : trimmed.slice(0, index);
};

export const basenamePath = (path: string): string =>
	path.replace(/\/+$/, "").split("/").pop() ?? path;

export const panelPath = (path: string): string => {
	const normalized = path.replace(/\\/g, "/");
	if (normalized === FILES_ROOT) return "/";
	if (normalized.startsWith(`${FILES_ROOT}/`)) return normalized.slice(FILES_ROOT.length);
	return normalized;
};

export async function fetchBytesCapped(
	url: string,
	maxBytes: number,
	label = "file"
): Promise<Uint8Array> {
	let download: Response;

	try {
		download = await fetchWithTimeout(url, {}, 60_000);
	} catch (cause) {
		throw new AdapterError(`Unable to download the ${label}`, "NETWORK", undefined, cause);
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

	return readResponseBytesCapped(download, maxBytes, tooLarge);
}
