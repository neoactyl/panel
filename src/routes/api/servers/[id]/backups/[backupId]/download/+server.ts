import { error } from "@sveltejs/kit";
import { AdapterError } from "#lib/adapter/sdk.ts";
import { getUserAdapter } from "#lib/server/panel/adapter.ts";
import { getPanelConfig, serverFeatureEnabled } from "#lib/server/config/settings.ts";
import { fetchWithTimeout } from "#lib/http.ts";
import type { RequestHandler } from "./$types";

const filename = (value: string) =>
  value.replace(/["\\\r\n]/g, "_") || "backup";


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

const fetchDownload = async (target: string): Promise<Response> => {
  let response: Response;
  try {
    response = await fetchWithTimeout(target, {}, 30_000);
  } catch {
    error(502, { message: "The file host could not be reached." });
  }
  assertSafeFinalUrl(response.url || target);
  return response!;
};

export const GET: RequestHandler = async ({ params, locals, url }) => {
  if (!locals.session || !locals.user) {
    error(401, { message: "Unauthorized" });
  }

  if (!serverFeatureEnabled("backups")) {
    error(404, { message: "This feature is disabled." });
  }

  const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);
  let target: string | null;

  try {
    target = await adapter.getBackupDownloadUrl(params.id, params.backupId);
  } catch (cause) {
    if (cause instanceof AdapterError) {
      error(cause.statusCode ?? 502, { message: cause.message });
    }

    throw cause;
  }

  if (!target) {
    error(501, { message: "This adapter does not expose backup downloads." });
  }

  const response = await fetchDownload(target);

  if (!response.ok || !response.body) {
    error(502, {
      message: `The backup host responded with ${response.status}.`,
    });
  }

  const headers: Record<string, string> = {
    "content-type":
      response.headers.get("content-type") ?? "application/octet-stream",
    "content-disposition": `attachment; filename="${filename(url.searchParams.get("name") ?? "backup")}"`,
  };

  const length = response.headers.get("content-length");
  if (length) headers["content-length"] = length;

  return new Response(response.body, { headers });
};
