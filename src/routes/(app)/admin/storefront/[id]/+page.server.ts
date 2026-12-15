import { error, redirect } from '@sveltejs/kit';
import {requireAdmin} from '#lib/server/auth/admin.ts';
import {
	deleteStorefrontItem,
	getStorefrontItem,
	loadStorefrontCatalog,
	saveStorefrontItem,
	StorefrontError,
	storefrontItemValuesFromForm
} from '#lib/server/catalog/storefront-admin.ts';
import { adminFormFailure, firstFormError } from '#lib/server/form-error.ts';
import { storefrontItemSchema, emptySchema } from '#lib/schemas.ts';
import { message, superValidate } from 'sveltekit-superforms/server';
import { zod4 } from 'sveltekit-superforms/adapters';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	requireAdmin(locals);

	const item = await getStorefrontItem(params.id);
	if (!item) error(404, { message: 'Storefront item not found.' });

	const [{ catalog, catalogError }, itemForm, deleteForm] = await Promise.all([
		loadStorefrontCatalog(),
		superValidate(
			{
				...item,
				name: item.name,
				description: item.description,
				icon: item.icon,
				kind: item.kind,
				enabled: item.enabled,
				oncePerUser: item.oncePerUser,
				price: item.price,
				renewalPrice: item.renewalPrice,
				durationDays: item.durationDays,
				renewable: item.renewable,
				stackable: item.stackable,
				removable: item.removable,
				cpu: item.cpu,
				memory: item.memory,
				disk: item.disk,
				node: item.node,
				softwareGroup: item.softwareGroup === null ? '' : String(item.softwareGroup),
				software: item.software === null ? '' : String(item.software),
				successMode: item.successMode,
				successUrl: item.successUrl,
				successMessage: item.successMessage,
				sortOrder: item.sortOrder
			},
			zod4(storefrontItemSchema),
			{ id: 'item' }
		),
		superValidate(zod4(emptySchema), { id: 'delete' })
	]);

	return { ...catalog, catalogError, item, itemForm, deleteForm };
};

export const actions: Actions = {
	save: async ({ locals, params, request }) => {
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

		try {
			await saveStorefrontItem(params.id, result.values, locals.user?.id);
		} catch (cause) {
			if (cause instanceof StorefrontError && cause.code === 'NOT_FOUND') {
				return message(form, 'Storefront item not found.', { status: 404 });
			}
			throw cause;
		}

		redirect(303, '/admin/storefront');
	},

	delete: async ({ locals, params, request }) => {
		const form = await superValidate(request, zod4(emptySchema), { id: 'delete' });

		const denied = await adminFormFailure(form, locals);
		if (denied) return denied;

		const deleted = await deleteStorefrontItem(params.id, locals.user?.id);
		if (!deleted) return message(form, 'Storefront item not found.', { status: 404 });

		redirect(303, '/admin/storefront');
	}
};

