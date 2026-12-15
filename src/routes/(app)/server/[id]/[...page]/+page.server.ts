import { error } from '@sveltejs/kit';
import { AdapterError, type PanelBlueprint } from '#lib/adapter/sdk.ts';
import { getUserAdapter } from '#lib/server/panel/adapter.ts';
import type { PageServerLoad } from './$types';

const normalize = (path: string) => path.replace(/^\/+|\/+$/g, '');

export const load: PageServerLoad = async ({ params, locals }) => {
	const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);
	let blueprint: PanelBlueprint = { pages: [] };
	try {
		blueprint = await adapter.getPanelBlueprint('server', params.id);
	} catch (cause) {
		if (!(cause instanceof AdapterError) || cause.code !== 'UNSUPPORTED') throw cause;
	}
	const requested = normalize(params.page);
	const page = blueprint.pages.find((entry) => normalize(entry.path) === requested);

	if (!page) {
		error(404, { message: 'Page not found.' });
	}

	return {
		blueprintPage: page,
		scope: 'server' as const,
		serverId: params.id
	};
};
