import { requireUser } from '#lib/server/auth/admin.ts';
import { error, fail } from '@sveltejs/kit';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import {
	defaultAddonDirectory,
	installAddon,
	parseAddonLoader,
	parseAddonSource,
	searchAddons
} from '#lib/server/panel/addons.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import { getBool, getSetting } from '#lib/server/config/settings.ts';
import { actionFailure } from '#lib/server/action-error.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params, url }) => {
	if (!getBool('addons.enabled')) {
		error(404, { message: 'The addon installer is disabled.' });
	}

	const query = (url.searchParams.get('q') ?? '').trim();
	const loader = parseAddonLoader(url.searchParams.get('loader'), 'paper');
	const source = parseAddonSource(url.searchParams.get('source')) ?? 'all';

	let results: Awaited<ReturnType<typeof searchAddons>>['results'] = [];
	let errors: string[] = [];

	if (query.length >= 2) {
		const search = await searchAddons(query, loader, source);
		results = search.results;
		errors = search.errors;
	}

	return {
		serverId: params.id,
		query,
		loader,
		source,
		results,
		errors,
		directory: defaultAddonDirectory(loader),
		curseforgeConfigured: Boolean(getSetting('addons.curseforgeKey').trim())
	};
};

export const actions: Actions = {
	install: async ({ locals, params, request }) => {
		requireUser(locals);

		if (!getBool('addons.enabled')) {
			return fail(400, { error: 'The addon installer is disabled.' });
		}

		const data = await request.formData();
		const source = parseAddonSource(String(data.get('source') ?? 'modrinth'));
		if (!source) {
			return fail(400, { error: 'Choose a valid addon source.' });
		}
		const projectId = String(data.get('projectId') ?? '').trim();
		const versionId = String(data.get('versionId') ?? '').trim() || undefined;
		const loader = parseAddonLoader(String(data.get('loader') ?? 'paper'), 'paper');
		const rawDirectory = String(data.get('directory') ?? '/plugins').trim() || '/plugins';
		const directorySegments = rawDirectory
			.replace(/\\/g, '/')
			.split('/')
			.filter(Boolean);
		if (directorySegments.some((segment) => segment === '.' || segment === '..')) {
			return fail(400, { error: 'The install directory is invalid.' });
		}
		const directory = `/${directorySegments.join('/')}`;

		if (!projectId) return fail(400, { error: 'Choose a project to install.' });

		const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);

		try {
			const entry = await installAddon(adapter, params.id, {
				source,
				projectId,
				loader,
				directory,
				versionId
			});

			logActivity({
				userId: locals.user?.id,
				action: 'server.addon.install',
				message: `Installed ${entry.name} on server ${params.id}.`,
				path: `/server/${params.id}/addons`,
				metadata: { source, projectId, loader, directory, filename: entry.name }
			});

			return { installed: entry.name, directory };
		} catch (cause) {
			return actionFailure(cause, 'The addon could not be installed.');
		}
	}
};
