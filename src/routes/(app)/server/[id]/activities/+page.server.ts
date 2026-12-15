import { isUnsupportedAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	try {
		return { activities: await getUserAdapter(locals.user?.id, locals.panelUserId).listActivities(params.id) };
	} catch (cause) {
		if (isUnsupportedAdapterError(cause)) {
			return { activities: [] };
		}
		throw cause;
	}
};
