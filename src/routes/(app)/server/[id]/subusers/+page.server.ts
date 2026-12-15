import { isUnsupportedAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);

	const permissionGroups = await adapter.listPermissionGroups().catch((cause) => {
		if (isUnsupportedAdapterError(cause)) return [];
		throw cause;
	});

	try {
		return {
			subusers: await adapter.listSubusers(params.id),
			permissionGroups
		};
	} catch (cause) {
		if (isUnsupportedAdapterError(cause)) {
			return { subusers: [], permissionGroups };
		}
		throw cause;
	}
};
