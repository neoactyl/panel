// Vitest alias target for $app/env/private (see vitest.config.ts).
// Exports each schema key from the live process.env so modules under
// test observe the same environment the test process was given.
export const DATABASE_URL = process.env.DATABASE_URL;
export const DATABASE_AUTH_TOKEN = process.env.DATABASE_AUTH_TOKEN;
export const TURSO_DATABASE_URL = process.env.TURSO_DATABASE_URL;
export const TURSO_AUTH_TOKEN = process.env.TURSO_AUTH_TOKEN;
export const ORIGIN = process.env.ORIGIN;
export const BETTER_AUTH_URL = process.env.BETTER_AUTH_URL;
export const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET;
export const SETTINGS_ENCRYPTION_KEY = process.env.SETTINGS_ENCRYPTION_KEY;
export const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID;
export const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
export const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
export const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID;
export const DISCORD_SHARD_IDS = process.env.DISCORD_SHARD_IDS;
export const DISCORD_SHARD_COUNT = process.env.DISCORD_SHARD_COUNT;
export const DISCORD_EMBED_BOT = process.env.DISCORD_EMBED_BOT;
export const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
export const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
