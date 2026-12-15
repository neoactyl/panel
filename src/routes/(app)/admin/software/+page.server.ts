import { error } from '@sveltejs/kit';
import {requireAdmin} from '#lib/server/auth/admin.ts';
import { loadSoftwareCatalog } from '#lib/server/catalog/software-admin.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	return loadSoftwareCatalog();
};
