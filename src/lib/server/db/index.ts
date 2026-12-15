import { drizzle } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client';
import * as schema from './schema.ts';
import { databaseConfig } from './connection.ts';

/**
 * Read the connection settings from `process.env` rather than `$app/env` so
 * this module can also be loaded by the production entry point (`server.ts`)
 * and by standalone scripts, which run outside the SvelteKit build.
 *
 * The connection is created lazily because `vite build` evaluates server
 * modules to analyse routes before the runtime environment exists. Importing
 * the module is safe; the first actual query still requires a configured
 * database.
 */
const createDatabase = () => {
	const config = databaseConfig(process.env);
	const client = createClient(config);

	const isLocal = !/^(?:libsql|https?|wss?):\/\//i.test(config.url);
	const pragmas = [
		'PRAGMA foreign_keys = ON',
		...(isLocal ? ['PRAGMA journal_mode = WAL', 'PRAGMA busy_timeout = 5000'] : [])
	];
	for (const pragma of pragmas) {
		void client.execute(pragma).catch((cause) => {
			console.warn(`[db] Could not apply ${pragma}:`, cause);
		});
	}

	return drizzle(client, { schema });
};

type Database = ReturnType<typeof createDatabase>;

let database: Database | undefined;

const current = () => (database ??= createDatabase());

export const db = new Proxy({} as Database, {
	get(_target, property) {
		const instance = current();
		const value = Reflect.get(instance, property, instance);
		return typeof value === 'function' ? value.bind(instance) : value;
	}
});

export const withBusyRetry = async <T>(work: () => Promise<T>, attempts = 6): Promise<T> => {
	let lastError: unknown;

	for (let attempt = 0; attempt < attempts; attempt++) {
		try {
			return await work();
		} catch (cause) {
			lastError = cause;
			const message = cause instanceof Error ? cause.message : String(cause);
			if (!/SQLITE_BUSY|database is locked|database table is locked/i.test(message)) {
				throw cause;
			}
			if (attempt === attempts - 1) throw cause;
			await new Promise((resolve) => setTimeout(resolve, 15 * 2 ** attempt));
		}
	}

	throw lastError;
};
