import { redirect } from "@sveltejs/kit";
import type { Handle, HandleServerError } from "@sveltejs/kit/hooks";
import { building } from "$app/env";
import { RetryAfterRateLimiter } from "sveltekit-rate-limiter/server";
import { getAuth } from "#lib/server/auth/auth.ts";
import { ensureOperationalSchema } from "#lib/server/db/bootstrap.ts";
import { serverEnv } from "#lib/server/config/env.ts";
import { logActivity, logError } from "#lib/server/system/logs.ts";
import { recordRequest } from "#lib/server/system/metrics.ts";
import {
  getPanelUserId,
  panelAuthEnabled,
} from "#lib/server/auth/panel-auth.ts";
import {
  SecurityError,
  assertLoginAllowed,
  getClientIp,
  recordLoginFailure,
} from "#lib/server/auth/security.ts";
import {
  getNumber,
  loadSettings,
} from "#lib/server/config/settings.ts";
import { svelteKitHandler } from "better-auth/svelte-kit";

const authLimiter = new RetryAfterRateLimiter({
  IP: [30, "10m"],
  IPUA: [12, "10m"],
});

const setupLimiter = new RetryAfterRateLimiter({
  IP: [15, "15m"],
  IPUA: [6, "15m"],
});

const adapterLimiter = new RetryAfterRateLimiter({
  IPUA: [120, "m"],
});

const rewardsLimiter = new RetryAfterRateLimiter({
  IPUA: [60, "m"],
});

const afkSessionLimiter = new RetryAfterRateLimiter({
  IP: [40, "10m"],
  IPUA: [20, "10m"],
});

// Voucher redemption and credit gifting live under /credits. Keep the limit
// tight so short voucher codes cannot be brute-forced.
const creditsLimiter = new RetryAfterRateLimiter({
  IP: [60, "10m"],
  IPUA: [20, "10m"],
});

const downloadLimiter = new RetryAfterRateLimiter({
  IP: [180, "m"],
  IPUA: [120, "m"],
});

const limiterFor = (method: string, pathname: string) => {
  if (
    method === "GET" &&
    pathname.startsWith("/api/servers/") &&
    pathname.endsWith("/download")
  ) {
    return downloadLimiter;
  }

  if (method !== "POST") return undefined;

  if (pathname === "/setup") return setupLimiter;
  if (
    pathname.startsWith("/auth/login") ||
    pathname.startsWith("/auth/register")
  ) {
    return authLimiter;
  }
  if (pathname.startsWith("/api/auth/")) return authLimiter;
  if (pathname === "/api/adapter") return adapterLimiter;
  // The gateway signs every internal request; the browser cannot reach it.
  if (pathname.startsWith("/api/afk/internal/")) return undefined;
  if (pathname === "/api/afk/session") return afkSessionLimiter;
  if (pathname.startsWith("/credits")) return creditsLimiter;
  if (
    pathname.startsWith("/afk") ||
    pathname.startsWith("/rewards") ||
    pathname.startsWith("/invite") ||
    pathname.startsWith("/j4r")
  ) {
    return rewardsLimiter;
  }

  return undefined;
};

const withSecurityHeaders = (response: Response, pathname = "") => {
  // Ad frames are the one response that may be embedded: they are rendered in a
  // sandboxed iframe so third-party ad scripts never share the panel origin.
  const frameable = pathname.startsWith("/ads/frame/");

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", frameable ? "SAMEORIGIN" : "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  if (frameable) {
    response.headers.set(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: data: blob:; " +
        "style-src 'unsafe-inline' https: data:; img-src https: data: blob:; media-src https: data: blob:; " +
        "font-src https: data:; connect-src https: wss: data: blob:; frame-src https: data:; child-src https: data:; " +
        "form-action https:; base-uri 'none'; object-src 'none'; frame-ancestors 'self'; " +
        "sandbox allow-scripts allow-forms allow-popups",
    );
  } else if (!response.headers.has("Content-Security-Policy")) {
    response.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' ws: wss: https:; " +
        "media-src 'self' data: blob: https:; frame-src 'self' https: data:; child-src 'self' https: data:; " +
        "worker-src 'self' blob:; manifest-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'none'",
    );
  }

  if (serverEnv.ORIGIN.startsWith("https://")) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }

  return response;
};

const handleBetterAuth: Handle = async ({ event, resolve }) => {
  const limiter = limiterFor(event.request.method, event.url.pathname);

  if (limiter) {
    const status = await limiter.check(event);

    if (status.limited) {
      logActivity({
        action: "request.rate_limited",
        severity: "warning",
        message: `Rate limit exceeded for ${event.url.pathname}`,
        ip: event.getClientAddress(),
        path: event.url.pathname,
        metadata: { retryAfter: status.retryAfter, reason: status.reason },
      });

      return withSecurityHeaders(
        new Response("Too many requests. Please try again shortly.", {
          status: 429,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Retry-After": String(status.retryAfter),
          },
        }),
      );
    }
  }

  const isUploadPath =
    (event.url.pathname.startsWith("/api/servers/") &&
      event.url.pathname.endsWith("/files/upload")) ||
    event.url.pathname.includes("/filemanager");
  if (
    !isUploadPath &&
    ["POST", "PUT", "PATCH"].includes(event.request.method)
  ) {
    const declared = Number(event.request.headers.get("content-length") ?? "");
    if (Number.isFinite(declared) && declared > 10 * 1024 * 1024) {
      return withSecurityHeaders(
        new Response("Request body is too large.", {
          status: 413,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
      );
    }
  }

  await ensureOperationalSchema();
  await loadSettings();

  if (
    event.request.method === "POST" &&
    event.url.pathname === "/api/auth/sign-up/email"
  ) {
    return withSecurityHeaders(
      new Response("Registration must go through the registration page.", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }),
    );
  }

  if (event.url.pathname.startsWith("/api/auth/admin/")) {
    return withSecurityHeaders(
      new Response("Not available.", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }),
    );
  }

  const isSignInRequest =
    event.request.method === "POST" &&
    event.url.pathname === "/api/auth/sign-in/email";
  const signInIp = isSignInRequest ? getClientIp(event) : "";
  let signInEmail = "";

  if (isSignInRequest) {
    try {
      await assertLoginAllowed(signInIp);
      signInEmail = await event.request
        .clone()
        .json()
        .then((body) => String((body as { email?: unknown })?.email ?? ""))
        .catch(() => "");
    } catch (cause) {
      if (cause instanceof SecurityError) {
        return withSecurityHeaders(
          new Response(cause.message, {
            status: 429,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          }),
        );
      }
      throw cause;
    }
  }

  const auth = getAuth();
  const session = await auth.api.getSession({ headers: event.request.headers });

  if (session) {
    event.locals.session = session.session;
    event.locals.user = session.user;
    event.locals.panelUserId = await getPanelUserId(session.user.id);

    if (
      panelAuthEnabled() &&
      event.url.pathname.startsWith("/server") &&
      !event.locals.panelUserId
    ) {
      redirect(307, "/settings");
    }
  }

  const response = await (async () => {
    const started = performance.now();
    let result: Response | undefined;

    try {
      result = await svelteKitHandler({ event, resolve, auth, building });
      return withSecurityHeaders(result, event.url.pathname);
    } finally {
      recordRequest(
        event.request.method,
        event.url.pathname,
        result?.status ?? 0,
        performance.now() - started,
        getNumber("monitor.slowMs"),
      );
    }
  })();

  if (isSignInRequest && response.status >= 400) {
    recordLoginFailure(signInIp, signInEmail);
  }

  return response;
};

export const handle: Handle = handleBetterAuth;

export const handleError: HandleServerError = ({ kind, error, event }) => {
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : 500;
  const message =
    typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : "An unexpected error occurred.";

  if (status < 500) {
    return { message };
  }

  const reference = crypto.randomUUID();
  const userId = event.locals.user?.id;

  logError({
    reference,
    userId,
    status,
    method: event.request.method,
    path: event.url.pathname,
    route: event.route.id,
    message,
    stack: error instanceof Error ? error.stack : null,
    metadata: { route: event.route.id, kind },
  });

  return {
    message:
      "An unexpected error occurred. Please try again or contact an administrator.",
    reference,
  };
};
