import { error } from "@sveltejs/kit";
import { fetchWithTimeout } from "#lib/http.ts";
import { getPanelConfig } from "#lib/server/config/settings.ts";

const isPrivateHostname = (hostname: string): boolean => {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
	return (
		host === "localhost" ||
		host.endsWith(".localhost") ||
		host.endsWith(".local") ||
		host.endsWith(".internal") ||
		host === "::1" ||
		/^127\./.test(host) ||
		/^10\./.test(host) ||
		/^192\.168\./.test(host) ||
		/^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
		/^169\.254\./.test(host) ||
		/^f[cd][0-9a-f]{2}:/i.test(host) ||
		/^fe80:/i.test(host)
	);
};

const assertSafeFinalUrl = (raw: string) => {
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		error(502, { message: "The download URL was invalid." });
	}

	const panelUrl = getPanelConfig().url;
	let panelHostname = "";
	try {
		panelHostname = new URL(panelUrl).hostname.toLowerCase();
	} catch {
		panelHostname = "";
	}

	if (parsed.protocol === "data:") return;

	const isPanelHost = parsed.hostname.toLowerCase() === panelHostname;
	if (!isPanelHost && (parsed.protocol !== "https:" || isPrivateHostname(parsed.hostname))) {
		error(502, { message: "The download was redirected to an unsafe address." });
	}
};

export const fetchSafeDownload = async (target: string, label: string): Promise<Response> => {
	let response: Response;
	try {
		response = await fetchWithTimeout(target, {}, 30_000);
	} catch {
		error(502, { message: `The ${label} host could not be reached.` });
	}
	assertSafeFinalUrl(response.url || target);
	return response!;
};

export const sanitizeDownloadFilename = (value: string): string =>
	value.replace(/["\\\r\n]/g, "_");

export const downloadResponse = (response: Response, filename: string, label: string): Response => {
	if (!response.ok || !response.body) {
		error(502, { message: `The ${label} host responded with ${response.status}.` });
	}

	const headers: Record<string, string> = {
		"content-type": response.headers.get("content-type") ?? "application/octet-stream",
		"content-disposition": `attachment; filename="${filename}"`,
	};

	const length = response.headers.get("content-length");
	if (length) headers["content-length"] = length;

	return new Response(response.body, { headers });
};
