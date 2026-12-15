import { redirect } from '@sveltejs/kit';
import {requireAdmin} from '#lib/server/auth/admin.ts';
import {
	loadStorefrontCatalog,
	saveStorefrontItem,
	storefrontItemValuesFromForm
} from '#lib/server/catalog/storefront-admin.ts';
import { adminFormFailure, firstFormError } from '#lib/server/form-error.ts';
import { storefrontItemSchema } from '#lib/schemas.ts';
import { message, superValidate } from 'sveltekit-superforms/server';
import { zod4 } from 'sveltekit-superforms/adapters';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	const [{ catalog, catalogError }, itemForm] = await Promise.all([
		loadStorefrontCatalog(),
		superValidate(zod4(storefrontItemSchema), { id: 'item' })
	]);

	return { ...catalog, catalogError, itemForm };
};

export const actions: Actions = {
	save: async ({ locals, request }) => {
		const form = await superValidate(request, zod4(storefrontItemSchema), { id: 'item' });

		const denied = await adminFormFailure(form, locals);
		if (denied) return denied;

		if (!form.valid) {
			return message(form, firstFormError(form), { status: 400 });
		}

		const result = storefrontItemValuesFromForm(form.data);
		if ('error' in result) {
			return message(form, result.error, { status: 400 });
		}

		await saveStorefrontItem(null, result.values, locals.user?.id);
		redirect(303, '/admin/storefront');
	}
};


