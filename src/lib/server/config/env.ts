import * as env from '$app/env/private';
import { createEnv } from '@t3-oss/env-core';
import { z } from 'zod';

const optionalString = z.preprocess((value) => (value === '' ? undefined : value), z.string().min(1).optional());

const serverSchema = {
	DATABASE_URL: optionalString,
	DATABASE_AUTH_TOKEN: optionalString,
	TURSO_DATABASE_URL: optionalString,
	TURSO_AUTH_TOKEN: optionalString,
	ORIGIN: z.string().url(),
	BETTER_AUTH_URL: z.string().url().optional(),
	BETTER_AUTH_SECRET: z.string().min(32),
	SETTINGS_ENCRYPTION_KEY: z.string().min(32).optional(),
	DISCORD_CLIENT_ID: optionalString,
	DISCORD_CLIENT_SECRET: optionalString,
	DISCORD_BOT_TOKEN: optionalString,
	DISCORD_GUILD_ID: optionalString,
	DISCORD_SHARD_IDS: optionalString,
	DISCORD_SHARD_COUNT: optionalString,
	DISCORD_EMBED_BOT: optionalString,
	STRIPE_SECRET_KEY: optionalString,
	STRIPE_WEBHOOK_SECRET: optionalString,
} as const;

type ServerEnv = { [K in keyof typeof serverSchema]: z.infer<(typeof serverSchema)[K]> };

let cached: ServerEnv | undefined;

const loadServerEnv = (): ServerEnv => {
	if (!cached) {
		// Spread into a plain object: createEnv deletes empty strings from
		// runtimeEnv, and imported environment modules are not mutable.
		cached = createEnv({
			server: serverSchema,
			runtimeEnv: { ...env },
			emptyStringAsUndefined: true,
		}) as unknown as ServerEnv;
	}
	return cached;
};

/**
 * Validated server environment, resolved lazily on first property access
 * (mirroring db/index.ts) so importing this module never validates.
 * That keeps build-time module evaluation and the standalone bot free
 * of placeholder environments.
 */
export const serverEnv: ServerEnv = new Proxy({} as ServerEnv, {
	get(_target, property) {
		return Reflect.get(loadServerEnv(), property);
	},
	has(_target, property) {
		return Reflect.has(loadServerEnv(), property);
	},
	ownKeys() {
		return Reflect.ownKeys(loadServerEnv());
	},
	getOwnPropertyDescriptor(_target, property) {
		return Reflect.getOwnPropertyDescriptor(loadServerEnv(), property);
	},
});
