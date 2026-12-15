import { describe, expect, it } from 'vitest';
import type { StorefrontItemFields } from '#lib/schemas.ts';
import { storefrontItemValuesFromForm } from './storefront-admin.ts';

const fields = (overrides: Partial<StorefrontItemFields> = {}): StorefrontItemFields => ({
	name: 'Test Item',
	description: 'A description',
	icon: 'package',
	kind: 'server',
	enabled: true,
	oncePerUser: false,
	renewable: true,
	stackable: true,
	removable: true,
	price: 100,
	renewalPrice: 80,
	durationDays: 30,
	cpu: 2,
	memory: 1024,
	disk: 2048,
	node: 'node-1',
	softwareGroup: '3',
	software: '',
	successMode: 'console',
	successUrl: '',
	successMessage: 'Done',
	sortOrder: 5,
	...overrides
});

const valuesOf = (data: StorefrontItemFields) => {
	const result = storefrontItemValuesFromForm(data);
	if (!('values' in result)) throw new Error(result.error);
	return result.values;
};

describe('storefrontItemValuesFromForm', () => {
	it('maps a full server item, parsing optional software ids', () => {
		const values = valuesOf(fields());

		expect(values).toMatchObject({
			name: 'Test Item',
			kind: 'server',
			price: 100,
			renewalPrice: 80,
			renewable: true,
			removable: true,
			cpu: 2,
			memory: 1024,
			disk: 2048,
			node: 'node-1',
			softwareGroup: 3,
			software: null,
			sortOrder: 5
		});
	});

	it('zeroes server-only fields for resource items and ignores invalid software ids', () => {
		const values = valuesOf(
			fields({
				kind: 'resource',
				renewalPrice: 999,
				renewable: true,
				removable: true,
				node: 'node-1',
				softwareGroup: 'bogus',
				software: 'bogus',
				cpu: 0,
				memory: 512,
				disk: null
			})
		);

		expect(values).toMatchObject({
			kind: 'resource',
			renewalPrice: 0,
			renewable: false,
			removable: false,
			node: '',
			softwareGroup: null,
			software: null,
			cpu: 0,
			memory: 512,
			disk: 0
		});
	});

	it('rejects full servers without at least 1 CPU', () => {
		expect(storefrontItemValuesFromForm(fields({ cpu: 0 }))).toEqual({
			error: 'CPU, memory, and disk must be at least 1 for full servers.'
		});
		expect(storefrontItemValuesFromForm(fields({ cpu: null }))).toEqual({
			error: 'CPU, memory, and disk must be at least 1 for full servers.'
		});
	});

	it('rejects resource items with no resources', () => {
		expect(
			storefrontItemValuesFromForm(
				fields({ kind: 'resource', cpu: 0, memory: null, disk: 0 })
			)
		).toEqual({ error: 'Resource upgrades need at least one non-zero resource.' });
	});

	it('rejects invalid software catalog ids for servers', () => {
		for (const softwareGroup of ['abc', '-1', '1.5']) {
			expect(storefrontItemValuesFromForm(fields({ softwareGroup }))).toEqual({
				error: 'Software selections must be valid catalog IDs.'
			});
		}
		expect(valuesOf(fields({ softwareGroup: '0', software: '12' }))).toMatchObject({
			softwareGroup: 0,
			software: 12
		});
	});
});
