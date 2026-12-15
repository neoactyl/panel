import { redirect } from '@sveltejs/kit';
import { getAuth } from '#lib/server/auth/auth.ts';
import { requireUser } from '#lib/server/auth/admin.ts';
import {
	getUserAdapter,
	panelAdapterConfigError
} from '#lib/server/panel/guarded-adapter.ts';
import { panelAuthEnabled } from '#lib/server/auth/panel-auth.ts';
import { getEffectiveQuota } from '#lib/server/quota/user.ts';
import { setUserSetting } from '#lib/server/db/user-settings.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.session || !locals.user) {
		redirect(302, '/auth/login');
	}

	const quota = await getEffectiveQuota(locals.user.id);

	// Unconfigured adapter (e.g. mock left selected in production): render the
	// dashboard with an explanation instead of throwing a 500 at every user
	// who signs in. An admin can fix it under Admin → Settings.
	const configError = panelAdapterConfigError();
	if (configError) {
		return {
			servers: [],
			linked: false,
			panelLinkAvailable: false,
			panelConfigError: configError.message,
			quota
		};
	}

	const panelLinkAvailable = panelAuthEnabled();

	if (!panelLinkAvailable) {
		return {
			servers: await getUserAdapter(locals.user.id, locals.panelUserId).getServers(),
			linked: true,
			panelLinkAvailable,
			panelConfigError: null,
			quota
		};
	}

	if (!locals.panelUserId) {
		return { servers: [], linked: false, panelLinkAvailable, panelConfigError: null, quota };
	}

	const servers = await getUserAdapter(locals.user.id, locals.panelUserId).getServers();

	return { servers, linked: true, panelLinkAvailable, panelConfigError: null, quota };
};

export const actions: Actions = {
	signout: async ({ request }) => {
		await getAuth().api.signOut({ headers: request.headers });
		redirect(302, '/auth/login');
	},
	saveSettings: async ({ locals, request }) => {
		const user = requireUser(locals);

		const data = await request.formData();
		const soundEnabled = String(data.get('soundEnabled') ?? '') === 'on';

		await setUserSetting(user.id, 'soundEnabled', soundEnabled);

		return { success: 'Settings saved.' };
	}
};
