/**
 * Shared panel adapter metadata.
 *
 * Keep this file free of server-only imports so both server loads and client
 * components can use it to render the adapter list.
 *
 * To add a new adapter:
 *   1. Add an entry to `PANEL_ADAPTERS` below.
 *   2. Add the matching case to `createPanelAdapter` in
 *      `src/lib/server/panel/create-panel-adapter.ts`.
 */
export type PanelAdapterDefinition = {
	id: string;
	label: string;
	description: string;
	requiresUrl: boolean;
	requiresToken: boolean;
	/** Whether the adapter needs a second token for server-scoped (client) API calls. */
	requiresClientToken: boolean;
};

export const PANEL_ADAPTERS = [
	{
		id: 'mock',
		label: 'Mock',
		description: 'Built-in demo panel with sample servers. No credentials required.',
		requiresUrl: false,
		requiresToken: false,
		requiresClientToken: false
	},
	{
		id: 'calagopus',
		label: 'Calagopus',
		description: 'Communicate with a Calagopus panel over its HTTP API.',
		requiresUrl: true,
		requiresToken: true,
		requiresClientToken: false
	},
	{
		id: 'pterodactyl',
		label: 'Pterodactyl',
		description:
			'Communicate with a Pterodactyl panel using an Application API key and, optionally, a Client API key.',
		requiresUrl: true,
		requiresToken: true,
		requiresClientToken: true
	}
] as const satisfies readonly PanelAdapterDefinition[];

export type PanelAdapterId = (typeof PANEL_ADAPTERS)[number]['id'];

export const DEFAULT_PANEL_ADAPTER: PanelAdapterId = 'mock';

export const PANEL_ADAPTER_IDS = PANEL_ADAPTERS.map(
	(adapter) => adapter.id
) as [PanelAdapterId, ...PanelAdapterId[]];

export const findPanelAdapter = (
	id: string
): (typeof PANEL_ADAPTERS)[number] | undefined =>
	PANEL_ADAPTERS.find((adapter) => adapter.id === id);

/**
 * Why the selected adapter cannot be used, or null when it can. Pure so the
 * production-mock guard and missing-credential cases are unit-testable;
 * `panelAdapterConfigError()` in the server adapter wraps this in an
 * AdapterError. Never silently fall back to another adapter.
 */
export const describePanelAdapterConfigProblem = (input: {
	adapterId: string;
	url: string;
	token: string;
	mockAllowed: boolean;
}): string | null => {
	const definition = findPanelAdapter(input.adapterId);

	if (!definition) {
		return `Unknown panel adapter "${input.adapterId}". Choose Calagopus or Pterodactyl in Admin → Settings (/admin/settings) under Panel connection.`;
	}

	if (definition.requiresUrl && !input.url) {
		return `The ${definition.label} panel URL is not configured. An administrator must set it in Admin → Settings (/admin/settings) under Panel connection.`;
	}

	if (definition.requiresToken && !input.token) {
		return `The ${definition.label} API token is not configured. An administrator must set it in Admin → Settings (/admin/settings) under Panel connection.`;
	}

	if (definition.id === 'mock' && !input.mockAllowed) {
		return 'The mock adapter is disabled in production, but it is the adapter selected for this panel. An administrator must choose Calagopus or Pterodactyl and set its panel URL and API token in Admin → Settings (/admin/settings) under Panel connection. (Set NEOACTYL_ALLOW_MOCK=1 only to run an explicit demo.)';
	}

	return null;
};

