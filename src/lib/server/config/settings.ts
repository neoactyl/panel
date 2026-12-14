import { eq, sql } from "drizzle-orm";
import {
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
} from "#lib/server/auth/crypto.ts";
import { db } from "#lib/server/db/index.ts";
import { settings } from "#lib/server/db/settings.ts";
import { recordSettingsCache } from "#lib/server/system/metrics.ts";

export const SETTING_DEFAULTS = {
  "brand.name": "Neoactyl",
  "brand.logo": "",
  "brand.description": "Game server management",
  "panel.adapter": "mock",
  "panel.url": "",
  "panel.token": "",
  "panel.clientToken": "",
  "panel.nodeCountries": "[]",
  "panel.linkAccounts": "true",
  "panel.createAccounts": "true",
  "auth.registration": "true",
  "quota.cpu": "400",
  "quota.memory": "8192",
  "quota.disk": "51200",
  "quota.databases": "0",
  "quota.allocations": "0",
  "server.default.cpu": "100",
  "server.default.memory": "2048",
  "server.default.disk": "10240",
  "server.allowCreate": "true",
  "server.maxPerUser": "0",
  "nav.afk": "true",
  "nav.j4r": "true",
  "nav.storefront": "true",
  "nav.rewards": "true",
  "nav.invites": "true",
  "feature.console": "true",
  "feature.filemanager": "true",
  "feature.databases": "true",
  "feature.allocations": "true",
  "feature.backups": "true",
  "feature.schedules": "true",
  "feature.startup": "true",
  "feature.subusers": "true",
  "feature.activities": "true",
  "feature.settings": "true",
  "feature.addons": "true",
  "credits.enabled": "true",
  "credits.currency": "Credits",
  "credits.creationCostEnabled": "true",
  "credits.creationCost": "0",
  "credits.defaultRenewalPrice": "0",
  "credits.intervalDays": "30",
  "credits.retryHours": "24",
  "credits.deleteAfterDays": "7",
  "credits.allowPurchase": "false",
  "credits.topupCurrency": "usd",
  "credits.topupPricePerCredit": "1",
  "credits.topupCustomEnabled": "true",
  "credits.topupMinCredits": "100",
  "credits.topupMaxCredits": "100000",
  "credits.topupAllowPromoCodes": "false",
  "credits.allowEarn": "true",
  "credits.giftEnabled": "true",
  "credits.giftMin": "1",
  "afk.enabled": "true",
  "afk.coinsPerMinute": "1",
  "afk.dailyCapMinutes": "120",
  "afk.minimumPayoutMinutes": "1",
  "afk.heartbeatSeconds": "15",
  "afk.minHeartbeatGapSeconds": "8",
  "afk.maxHeartbeatGapSeconds": "45",
  "afk.idleTimeoutSeconds": "300",
  "afk.requireVisible": "true",
  "afk.requireFocus": "true",
  "afk.requireInteraction": "true",
  "afk.minInteractionsPerBeat": "1",
  "afk.challengeEnabled": "true",
  "afk.challengeMinSeconds": "180",
  "afk.challengeMaxSeconds": "420",
  "afk.challengeWindowSeconds": "45",
  "afk.challengeMinResponseMs": "400",
  "afk.maxStrikes": "3",
  "afk.cooldownMinutes": "15",
  "afk.sessionTicketSeconds": "45",
  "afk.maxSessionsPerIp": "2",
  "afk.bindSessionToIp": "false",
  "afk.bindSessionToUserAgent": "true",
  "afk.dayResetHourUtc": "0",
  "tasks.enabled": "true",
  "ui.soundEnabled": "true",
  "tasks.defaultReward": "10",
  "tasks.cooldownHours": "24",
  "tasks.linkvertiseUserId": "",
  "tasks.linkvertiseApiKey": "",
  "ads.enabled": "true",
  "vouchers.enabled": "true",
  "stripe.secretKey": "",
  "stripe.webhookSecret": "",
  "smtp.enabled": "false",
  "smtp.host": "",
  "smtp.port": "587",
  "smtp.secure": "false",
  "smtp.requireTls": "true",
  "smtp.ignoreTls": "false",
  "smtp.user": "",
  "smtp.password": "",
  "smtp.fromEmail": "",
  "smtp.fromName": "",
  "smtp.replyTo": "",
  "auth.requireEmailVerification": "false",
  "email.events.emailVerification": "true",
  "email.events.passwordReset": "true",
  "email.events.serverExpiringSoon": "true",
  "email.events.serverSuspended": "true",
  "email.events.serverDeletionWarning": "true",
  "email.events.serverDeleted": "true",
  "email.events.renewalFailed": "true",
  "email.events.serverRenewed": "true",
  "email.events.topup": "true",
  "email.events.giftReceived": "true",
  "email.events.voucherRedeemed": "true",
  "email.events.referralReward": "true",
  "email.events.inviteReward": "true",
  "email.events.j4rReward": "true",
  "invites.enabled": "true",
  "invites.rewardCoins": "0",
  "invites.rewardCpu": "0",
  "invites.rewardMemory": "0",
  "invites.rewardDisk": "0",
  "invites.rewardServerSlots": "0",
  "discord.clientId": "",
  "discord.clientSecret": "",
  "discord.guildId": "",
  "discord.j4rGuildIds": "",
  "discord.inviteUrl": "",
  "discord.botToken": "",
  "discord.requiredRoleId": "",
  "discord.panelAdminRoleIds": "",
  "discord.panelAdminUserIds": "",
  "discord.j4rEnabled": "true",
  "discord.j4rRewardCoins": "0",
  "discord.boostRewardCoins": "0",
  "discord.requireMembership": "true",
  "discord.inviteTrackingEnabled": "true",
  "discord.inviteMinAccountAgeDays": "30",
  "discord.inviteRequireStillMember": "true",
  "discord.inviteTiers":
    '[{"invites":1,"coins":10},{"invites":5,"coins":30},{"invites":10,"coins":75}]',
  "discord.roleRewardCoins": "0",
  "security.blockVpn": "false",
  "security.maxAccountsPerIp": "3",
  "security.registrationWindowHours": "24",
  "security.maxFailedLogins": "10",
  "security.lockoutMinutes": "15",
  "addons.enabled": "true",
  "addons.curseforgeKey": "",
  "monitor.slowMs": "750",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

const defaults: Record<SettingKey, string> = { ...SETTING_DEFAULTS };
let cache: Record<string, string> = { ...defaults };
let loaded = false;
let loadFailureLogged = false;
let loadingSettings: Promise<void> | undefined;
let lastLoadedAt = 0;
let lastLoadFailedAt = 0;
let settingsVersion = 0;

const SETTINGS_TTL_MS = 30_000;
const SETTINGS_FAILURE_BACKOFF_MS = 5_000;

export const getSettingsVersion = () => settingsVersion;

export const isSecurePanelUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    if (url.protocol !== "http:") return false;
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
      url.hostname.toLowerCase(),
    );
  } catch {
    return false;
  }
};

export const SETTING_KEYS = Object.keys(SETTING_DEFAULTS) as SettingKey[];

export const SECRET_SETTINGS = [
  "panel.token",
  "panel.clientToken",
  "discord.clientSecret",
  "discord.botToken",
  "tasks.linkvertiseApiKey",
  "addons.curseforgeKey",
  "stripe.secretKey",
  "stripe.webhookSecret",
  "smtp.password",
] as const satisfies readonly SettingKey[];

/**
 * Settings managed by the dedicated admin Email page. They are deliberately
 * excluded from the general settings form so its schema does not have to
 * round-trip long template text and SMTP secrets.
 */
export const EMAIL_SETTING_KEYS = [
  "smtp.enabled",
  "smtp.host",
  "smtp.port",
  "smtp.secure",
  "smtp.requireTls",
  "smtp.ignoreTls",
  "smtp.user",
  "smtp.password",
  "smtp.fromEmail",
  "smtp.fromName",
  "smtp.replyTo",
  "auth.requireEmailVerification",
  "email.events.emailVerification",
  "email.events.passwordReset",
  "email.events.serverExpiringSoon",
  "email.events.serverSuspended",
  "email.events.serverDeletionWarning",
  "email.events.serverDeleted",
  "email.events.renewalFailed",
  "email.events.serverRenewed",
  "email.events.topup",
  "email.events.giftReceived",
  "email.events.voucherRedeemed",
  "email.events.referralReward",
  "email.events.inviteReward",
  "email.events.j4rReward",
] as const satisfies readonly SettingKey[];

const emailSettingKeys: ReadonlySet<string> = new Set(EMAIL_SETTING_KEYS);

/** Setting keys rendered by the general admin settings form. */
export const PANEL_SETTING_KEYS = SETTING_KEYS.filter(
  (key) => !emailSettingKeys.has(key),
);

export const isSecretSetting = (key: string): boolean =>
  (SECRET_SETTINGS as readonly string[]).includes(key);

export const BOOLEAN_SETTINGS = SETTING_KEYS.filter(
  (key) => defaults[key] === "true" || defaults[key] === "false",
);

export const NUMBER_SETTINGS = SETTING_KEYS.filter(
  (key) => /^\d+$/.test(defaults[key]) && key !== "panel.token",
);

export const SERVER_FEATURES = [
  { key: "feature.console", slug: "console", label: "Console" },
  { key: "feature.filemanager", slug: "filemanager", label: "File Manager" },
  { key: "feature.databases", slug: "databases", label: "Databases" },
  { key: "feature.allocations", slug: "allocations", label: "Allocations" },
  { key: "feature.backups", slug: "backups", label: "Backups" },
  { key: "feature.schedules", slug: "schedules", label: "Schedules" },
  { key: "feature.startup", slug: "startup", label: "Startup" },
  { key: "feature.subusers", slug: "subusers", label: "Subusers" },
  { key: "feature.activities", slug: "activities", label: "Activities" },
  { key: "feature.addons", slug: "addons", label: "Addon Installer" },
  { key: "feature.settings", slug: "settings", label: "Settings" },
] as const satisfies readonly {
  key: SettingKey;
  slug: string;
  label: string;
}[];

export const loadSettings = async (force = false) => {
  if (loadingSettings) return loadingSettings;

  const now = Date.now();

  if (!force && loaded && now - lastLoadedAt < SETTINGS_TTL_MS) {
    recordSettingsCache(true);
    return;
  }

  if (!force && now - lastLoadFailedAt < SETTINGS_FAILURE_BACKOFF_MS) {
    recordSettingsCache(true);
    return;
  }

  loadingSettings = (async () => {
    recordSettingsCache(false);

    try {
      const rows = await db.select().from(settings);
      const next: Record<string, string> = { ...defaults };
      const plaintextSecrets: Array<{ key: SettingKey; value: string }> = [];

      for (const row of rows) {
        if (!Object.hasOwn(defaults, row.key)) continue;

        const key = row.key as SettingKey;

        if (!isSecretSetting(key)) {
          next[key] = row.value;
          continue;
        }

        try {
          next[key] = decryptSecret(row.value);
          if (row.value && !isEncryptedSecret(row.value)) {
            plaintextSecrets.push({ key, value: next[key] });
          }
        } catch (cause) {
          console.error(
            `Unable to decrypt the stored "${key}" setting. ` +
              `The stored value was left unchanged; check SETTINGS_ENCRYPTION_KEY ` +
              `(or BETTER_AUTH_SECRET if no dedicated key is set).`,
            cause,
          );
          next[key] = "";
        }
      }

      const changed =
        !loaded ||
        Object.keys(next).some((key) => next[key] !== cache[key]);
      cache = next;
      loaded = true;
      lastLoadedAt = Date.now();
      lastLoadFailedAt = 0;
      loadFailureLogged = false;
      if (changed) settingsVersion++;

      for (const secret of plaintextSecrets) {
        try {
          await db
            .update(settings)
            .set({ value: encryptSecret(secret.value), updatedAt: new Date() })
            .where(eq(settings.key, secret.key))
            .run();
        } catch (cause) {
          console.error(
            `Unable to encrypt the stored "${secret.key}" setting.`,
            cause,
          );
        }
      }
    } catch (cause) {
      lastLoadFailedAt = Date.now();
      if (!loadFailureLogged) {
        console.error("Unable to load settings; using defaults.", cause);
        loadFailureLogged = true;
      }
    } finally {
      loadingSettings = undefined;
    }
  })();

  return loadingSettings;
};

export const getSetting = (key: SettingKey): string =>
  cache[key] ?? defaults[key] ?? "";

export const getNumber = (key: SettingKey): number => {
  const value = Number(getSetting(key));
  return Number.isFinite(value) ? value : Number(defaults[key] ?? 0);
};

export const getBool = (key: SettingKey): boolean =>
  ["true", "1", "yes", "on"].includes(getSetting(key).trim().toLowerCase());

export const getPanelConfig = () => ({
  adapter: getSetting("panel.adapter").trim().toLowerCase() || "mock",
  url: getSetting("panel.url").trim(),
  token: getSetting("panel.token"),
  clientToken: getSetting("panel.clientToken"),
});

const publicLogo = (value: string) => {
  if (!value) return "";
  if (value.startsWith("data:")) return "/api/branding/logo";
  return value;
};

export const getBranding = () => ({
  name: getSetting("brand.name") || "Neoactyl",
  logo: publicLogo(getSetting("brand.logo")),
  description: getSetting("brand.description"),
});

export const getPublicSettings = () => ({
  branding: getBranding(),
  registration: getBool("auth.registration"),
  nav: {
    afk: getBool("nav.afk"),
    j4r: getBool("nav.j4r"),
    storefront: getBool("nav.storefront"),
    rewards: getBool("nav.rewards"),
    invites: getBool("nav.invites"),
  },
  features: {
    rewards:
      getBool("credits.allowEarn") &&
      (getBool("tasks.enabled") || getBool("vouchers.enabled")),
    gifts: getBool("credits.enabled") && getBool("credits.giftEnabled"),
    invites: getBool("invites.enabled"),
    addons: getBool("addons.enabled"),
  },
  ui: {
    soundEnabled: getBool("ui.soundEnabled"),
  },
});

export const getServerFeatures = () => {
  const features: Record<string, boolean> = {};

  for (const feature of SERVER_FEATURES) {
    features[feature.slug] = getBool(feature.key);
  }

  return features;
};

export const serverFeatureEnabled = (slug: string) => {
  const feature = SERVER_FEATURES.find((entry) => entry.slug === slug);
  return feature ? getBool(feature.key) : true;
};

export const getQuota = () => ({
  cpu: getNumber("quota.cpu"),
  memory: getNumber("quota.memory"),
  disk: getNumber("quota.disk"),
  maxDatabases: getNumber("quota.databases"),
  maxAllocations: getNumber("quota.allocations"),
});

export const getDefaultServerLimits = () => ({
  cpu: getNumber("server.default.cpu"),
  memory: getNumber("server.default.memory"),
  disk: getNumber("server.default.disk"),
});

export const updateSettings = async (
  values: Partial<Record<SettingKey, string>>,
) => {
  const entries = Object.entries(values)
    .filter(([key]) => Object.hasOwn(defaults, key))
    .map(([key, value]) => ({ key, value: String(value ?? "") }));

  if (entries.length === 0) return;

  const rows = entries.map((entry) => ({
    key: entry.key,
    value:
      isSecretSetting(entry.key) && entry.value
        ? encryptSecret(entry.value)
        : entry.value,
    updatedAt: new Date(),
  }));

  await db
    .insert(settings)
    .values(rows)
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: sql`excluded.value`,
        updatedAt: sql`excluded.updated_at`,
      },
    })
    .run();

  let changed = false;
  for (const entry of entries) {
    if (cache[entry.key] !== entry.value) changed = true;
    cache[entry.key] = entry.value;
  }
  if (changed) settingsVersion++;

  loaded = true;
  lastLoadedAt = Date.now();
};
