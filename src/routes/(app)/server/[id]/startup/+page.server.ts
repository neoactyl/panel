import { isUnsupportedAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, parent, locals }) => {
	const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);

	try {
		return { startup: await adapter.getStartup(params.id) };
	} catch (cause) {
		if (isUnsupportedAdapterError(cause)) {
			const { server } = await parent();
			return {
				startup: {
					image: server.image,
					command: '',
					variables: []
				}
			};
		}
		throw cause;
	}
};
