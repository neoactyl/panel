import { readFileSync } from 'node:fs';
import { getTableName, isTable } from 'drizzle-orm/table';
import { describe, expect, it } from 'vitest';
import * as ops from './operational-schema.ts';

const bootstrapSource = readFileSync(new URL('./bootstrap.ts', import.meta.url), 'utf8');
const bootstrapTables = [...bootstrapSource.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(
	(match) => match[1] as string,
);
const opsTables: string[] = (Object.values(ops) as unknown[])
	.filter(isTable)
	.map((table) => getTableName(table));

const BOOTSTRAP_ONLY_TABLES = ['user_settings'];

describe('bootstrap/op schema parity', () => {
	it('bootstrap creates every table defined in ops.ts', () => {
		const missing = opsTables.filter((table) => !bootstrapTables.includes(table));
		expect(missing).toEqual([]);
	});

	it('bootstrap creates no table that ops.ts does not define', () => {
		const extra = bootstrapTables.filter(
			(table) => !opsTables.includes(table) && !BOOTSTRAP_ONLY_TABLES.includes(table),
		);
		expect(extra).toEqual([]);
	});
});
