import { error } from '@sveltejs/kit';
import { type PanelBlueprint } from '#lib/adapter/sdk.ts';
import { isUnsupportedAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import type { PageServerLoad } from './$types';

const normalize = (path: string) => path.replace(/^\/+|\/+$/g, '');

export const load: PageServerLoad = async ({ params, locals }) => {
	const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);
	let blueprint: PanelBlueprint = { pages: [] };
	try {
		blueprint = await adapter.getPanelBlueprint('server', params.id);
	} catch (cause) {
		if (!isUnsupportedAdapterError(cause)) throw cause;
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
