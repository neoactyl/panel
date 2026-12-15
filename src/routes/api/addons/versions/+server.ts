import { error, json } from '@sveltejs/kit';
import {
	listAddonVersions,
	parseAddonLoader,
	parseAddonSource
} from '#lib/server/panel/addons.ts';
import { getBool } from '#lib/server/config/settings.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.session || !locals.user) {
		error(401, { message: 'Unauthorized' });
	}

	if (!getBool('addons.enabled')) {
		error(404, { message: 'The addon installer is disabled.' });
	}

	const source = parseAddonSource(url.searchParams.get('source'));
	const projectId = (url.searchParams.get('projectId') ?? '').trim();

	if (!source) {
		error(400, { message: 'Choose a valid addon source.' });
	}

	if (!projectId) {
		error(400, { message: 'Choose a project first.' });
	}

	try {
		const versions = await listAddonVersions(
			source,
			projectId,
			parseAddonLoader(url.searchParams.get('loader'), 'any')
		);

		return json({ versions });
	} catch (cause) {
		return json(
			{
				message:
					cause instanceof Error ? cause.message : 'Could not load the versions for that project.'
			},
			{ status: 502 }
		);
	}
};
