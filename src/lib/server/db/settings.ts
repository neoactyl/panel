/**
 * Drizzle table definition for the `settings` key/value table only.
 * The sole settings API is `config/settings.ts` (defaults, caching,
 * secret encryption); do not query this table for ad-hoc settings access.
 */
import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const settings = sqliteTable('settings', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.notNull()
});
