import { requireUser } from '#lib/server/auth/admin.ts';
import { getAfkState } from '#lib/server/afk/service.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const state = await getAfkState(requireUser(locals).id);

	return {
		state,
		transport: 'websocket' as const
	};
};
