import { describe, expect, it } from 'vitest';
import { describePanelAdapterConfigProblem } from './registry.ts';

describe('describePanelAdapterConfigProblem', () => {
	it('rejects the mock adapter when it is not allowed (production)', () => {
		const problem = describePanelAdapterConfigProblem({
			adapterId: 'mock',
			url: '',
			token: '',
			mockAllowed: false
		});

		expect(problem).toContain('mock adapter is disabled in production');
		expect(problem).toContain('/admin/settings');
		expect(problem).toContain('NEOACTYL_ALLOW_MOCK=1');
	});

	it('allows mock during development', () => {
		expect(
			describePanelAdapterConfigProblem({
				adapterId: 'mock',
				url: '',
				token: '',
				mockAllowed: true
			})
		).toBeNull();
	});

	it('names the missing panel URL instead of falling back to mock', () => {
		const problem = describePanelAdapterConfigProblem({
			adapterId: 'calagopus',
			url: '',
			token: 'secret',
			mockAllowed: false
		});

		expect(problem).toContain('Calagopus panel URL is not configured');
	});

	it('names the missing API token', () => {
		const problem = describePanelAdapterConfigProblem({
			adapterId: 'pterodactyl',
			url: 'https://panel.example.com',
			token: '',
			mockAllowed: false
		});

		expect(problem).toContain('Pterodactyl API token is not configured');
	});

	it('rejects unknown adapter ids', () => {
		expect(
			describePanelAdapterConfigProblem({
				adapterId: 'nope',
				url: '',
				token: '',
				mockAllowed: true
			})
		).toContain('Unknown panel adapter "nope"');
	});

	it('accepts a fully configured real adapter', () => {
		expect(
			describePanelAdapterConfigProblem({
				adapterId: 'calagopus',
				url: 'https://panel.example.com',
				token: 'secret',
				mockAllowed: false
			})
		).toBeNull();
	});
});
