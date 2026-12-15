import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => ({
	backups: await getUserAdapter(locals.user?.id, locals.panelUserId).listBackups(params.id)
});
