import { error, fail } from "@sveltejs/kit";
import type { User } from "better-auth";
import { eq } from "drizzle-orm";
import { db } from "#lib/server/db/index.ts";
import { session, user } from "#lib/server/db/auth.schema.ts";
import { panelAccount } from "#lib/server/db/schema.ts";
import { getAdapter } from "#lib/server/panel/adapter.ts";
import { getPanelAccount } from "#lib/server/auth/panel-auth.ts";
import { ADMIN_ROLE, USER_ROLE } from "#lib/schemas.ts";

type RoleUser = unknown;

export const isAdmin = (value: RoleUser) =>
  typeof value === "object" &&
  value !== null &&
  "role" in value &&
  (value as { role?: unknown }).role === "admin";

/** Throw a 403 unless the request belongs to an administrator. */
export const requireAdmin = (locals: App.Locals): User => {
  if (!isAdmin(locals.user) || !locals.user) {
    error(403, { message: "Administrator access is required." });
  }

  return locals.user;
};

/** Throw a 401 unless the request belongs to a signed-in user. */
export const requireUser = (locals: App.Locals): User => {
  if (!locals.user) {
    error(401, { message: "You must be signed in." });
  }

  return locals.user;
};

/** Return a 403 form failure unless the request belongs to an administrator. */
export const adminFailure = (locals: App.Locals) =>
  isAdmin(locals.user)
    ? null
    : fail(403, { message: "Administrator access is required." });

let adminState: { promise: Promise<boolean>; expiresAt: number } | undefined;

const ADMIN_CACHE_TTL_MS = 15_000;

export const invalidateAdminCache = () => {
  adminState = undefined;
};

export const hasAdminUncached = async (): Promise<boolean> =>
  (
    await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.role, ADMIN_ROLE))
      .limit(1)
  ).length > 0;

export const hasAdmin = (): Promise<boolean> => {
  if (!adminState || adminState.expiresAt <= Date.now()) {
    const promise = hasAdminUncached()
      .catch((cause) => {
        // A transient database error must not be cached as "no admin exists",
        // otherwise every request is redirected to /setup until a restart.
        console.error("Unable to check for an administrator account.", cause);
        if (adminState?.promise === promise) adminState = undefined;
        return false;
      });

    adminState = { promise, expiresAt: Date.now() + ADMIN_CACHE_TTL_MS };
  }

  return adminState.promise;
};

export const setUserRole = async (userId: string, role: typeof ADMIN_ROLE | typeof USER_ROLE) => {
  await db.update(user).set({ role }).where(eq(user.id, userId)).run();
  invalidateAdminCache();
};

export const setUserBanned = async (
  userId: string,
  banned: boolean,
  reason?: string | null,
) => {
  await db
    .update(user)
    .set({
      banned,
      banReason: banned ? (reason ?? "Banned by an administrator") : null,
      banExpires: null,
    })
    .where(eq(user.id, userId))
    .run();

  if (banned) {
    await db.delete(session).where(eq(session.userId, userId)).run();
  }
};

export const deleteUser = async (
  userId: string,
  deletePanelAccount: boolean = false,
) => {
  if (deletePanelAccount) {
    const panelAccountData = await getPanelAccount(userId);
    if (panelAccountData) {
      const adapter = getAdapter();
      if (adapter.capabilities.accounts.delete) {
        await adapter.deleteUser(panelAccountData.panelUserId);
      }
      await db
        .delete(panelAccount)
        .where(eq(panelAccount.userId, userId))
        .run();
    }
  }

  await db.delete(session).where(eq(session.userId, userId)).run();

  await db.delete(user).where(eq(user.id, userId)).run();
  invalidateAdminCache();
};
