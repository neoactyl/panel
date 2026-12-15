import { isUnsupportedAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	try {
		return { schedules: await getUserAdapter(locals.user?.id, locals.panelUserId).listSchedules(params.id) };
	} catch (cause) {
		if (isUnsupportedAdapterError(cause)) {
			return { schedules: [] };
		}
		throw cause;
	}
};
