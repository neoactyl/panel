import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { user } from './auth.schema.ts';

export const panelAccount = sqliteTable('panel_account', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),
	panelUserId: text('panel_user_id').notNull().unique(),
	panelEmail: text('panel_email').notNull(),
	linkedAt: integer('linked_at', { mode: 'timestamp_ms' })
		.default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
		.notNull()
});

export * from './auth.schema.ts';
export * from './settings.ts';
export * from './operational-schema.ts';
