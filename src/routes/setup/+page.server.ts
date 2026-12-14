import { fail, redirect } from "@sveltejs/kit";
import { getAuth, type AuthApi } from "#lib/server/auth/auth.ts";
import { hasAdmin, setUserRole } from "#lib/server/auth/admin.ts";
import { user } from "#lib/server/db/auth.schema.ts";
import { db } from "#lib/server/db/index.ts";
import { resetAdapter } from "#lib/server/panel/adapter.ts";
import {
  DEFAULT_PANEL_ADAPTER,
  findPanelAdapter,
} from "#lib/adapter/registry.ts";
import {
  getPanelConfig,
  isSecurePanelUrl,
  loadSettings,
  updateSettings,
} from "#lib/server/config/settings.ts";
import { eq } from "drizzle-orm";
import type { Actions, PageServerLoad } from "./$types";

const str = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

const adminExistsFresh = async () =>
  (
    await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.role, "admin"))
      .limit(1)
  ).length > 0;

let setupChain: Promise<unknown> = Promise.resolve();
const withSetupLock = <T>(work: () => Promise<T>): Promise<T> => {
  const run = setupChain.then(work, work);
  setupChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
};

const isValidLogo = (logo: string): boolean =>
  !logo ||
  /^https?:\/\//i.test(logo) ||
  (/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(logo) &&
    logo.length <= 1_400_000);

export const load: PageServerLoad = async () => {
  if (await hasAdmin()) {
    redirect(302, "/admin");
  }

  const panel = getPanelConfig();

  return {
    form: {
      appName: "Neoactyl",
      description: "",
      logo: "",
      adapter: findPanelAdapter(panel.adapter)?.id ?? DEFAULT_PANEL_ADAPTER,
      panelUrl: panel.url ?? "",
      panelToken: "",
      panelClientToken: "",
    },
    branding: {
      name: "Neoactyl",
      logo: "",
    },
    panel: {
      adapter: panel.adapter,
      url: panel.url,
      tokenSet: Boolean(panel.token),
      clientTokenSet: Boolean(panel.clientToken),
    },
  };
};

export const actions: Actions = {
  setup: async (event) =>
    withSetupLock(async () => {
      if (await adminExistsFresh()) {
        return fail(403, { error: "Setup has already been completed." });
      }

      const form = await event.request.formData();

      const name = str(form, "name");
      const email = str(form, "email").trim().toLowerCase();
      const password = str(form, "password");
      const confirmPassword = str(form, "confirmPassword");
      const appName = str(form, "appName") || "Neoactyl";
      const description = str(form, "description") || "Game server management";
      const logo = str(form, "logo").trim();
      const adapter = str(form, "adapter");
      const panelUrl = str(form, "panelUrl");
      const panelToken = str(form, "panelToken");
      const panelClientToken = str(form, "panelClientToken");
      const adapterDefinition =
        findPanelAdapter(adapter) ?? findPanelAdapter(DEFAULT_PANEL_ADAPTER)!;

      if (!name || !email || !password || !confirmPassword) {
        return fail(400, { error: "All fields are required." });
      }

      if (password !== confirmPassword) {
        return fail(400, { error: "Passwords do not match." });
      }

      const existing = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, email))
        .limit(1);

      if (existing.length > 0) {
        return fail(400, { error: "That email already exists. Sign in first." });
      }

      if (adapterDefinition.requiresUrl && !isSecurePanelUrl(panelUrl)) {
        return fail(400, {
          error: `A valid https:// ${adapterDefinition.label} panel URL is required (http:// is only allowed for localhost).`,
        });
      }
      if (adapterDefinition.requiresToken && !panelToken) {
        return fail(400, {
          error: `A panel API token is required for ${adapterDefinition.label}.`,
        });
      }
      if (!isValidLogo(logo)) {
        return fail(400, {
          error: "Logo must be an http(s) URL or a PNG/JPEG/GIF/WebP image.",
        });
      }

      let created: Awaited<ReturnType<AuthApi["signUpEmail"]>>;

      try {
        created = await getAuth().api.signUpEmail({
          body: { name, email, password },
        });
      } catch {
        return fail(400, {
          error: "Unable to create the administrator account.",
        });
      }

      if (await adminExistsFresh()) {
        return fail(409, {
          error:
            "Another administrator account was created first. Sign in with that account.",
        });
      }

      await setUserRole(created.user.id, "admin");

      await updateSettings({
        "brand.name": appName,
        "brand.logo": logo,
        "brand.description": description,
        "panel.adapter": adapterDefinition.id,
        "panel.url": panelUrl,
        "panel.token": !panelToken ? getPanelConfig().token : panelToken,
        "panel.clientToken": !panelClientToken
          ? getPanelConfig().clientToken
          : panelClientToken,
      });
      await loadSettings(true);
      resetAdapter();

      redirect(303, "/admin");
    }),
};
