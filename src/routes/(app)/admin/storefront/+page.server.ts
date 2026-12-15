import { error } from '@sveltejs/kit';
import {requireAdmin} from '#lib/server/auth/admin.ts';
import { listStorefrontItems } from '#lib/server/catalog/storefront-admin.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	return { items: await listStorefrontItems() };
};
