import { describe, expect, it } from 'vitest';
import { parseAddonLoader, parseAddonSource } from './addons.ts';

describe('parseAddonSource', () => {
	it('accepts the two known sources', () => {
		expect(parseAddonSource('modrinth')).toBe('modrinth');
		expect(parseAddonSource('curseforge')).toBe('curseforge');
	});

	it('rejects anything else', () => {
		expect(parseAddonSource('bogus')).toBeNull();
		expect(parseAddonSource('all')).toBeNull();
		expect(parseAddonSource('')).toBeNull();
		expect(parseAddonSource(null)).toBeNull();
		expect(parseAddonSource(undefined)).toBeNull();
	});
});

describe('parseAddonLoader', () => {
	it('accepts known loaders', () => {
		expect(parseAddonLoader('fabric', 'paper')).toBe('fabric');
		expect(parseAddonLoader('any', 'paper')).toBe('any');
	});

	it('falls back for unknown or missing values', () => {
		expect(parseAddonLoader('bogus', 'paper')).toBe('paper');
		expect(parseAddonLoader(null, 'any')).toBe('any');
		expect(parseAddonLoader(undefined, 'any')).toBe('any');
	});
});
