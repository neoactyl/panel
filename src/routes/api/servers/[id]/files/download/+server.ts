import { error } from '@sveltejs/kit';
import { throwAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import { serverFeatureEnabled } from '#lib/server/config/settings.ts';
import { downloadResponse, fetchSafeDownload, sanitizeDownloadFilename } from '#lib/server/downloads.ts';
import type { RequestHandler } from './$types';

const filename = (path: string) =>
	sanitizeDownloadFilename(decodeURIComponent(path.split('/').pop() || 'download'));

export const GET: RequestHandler = async ({ params, locals, url }) => {
	if (!locals.session || !locals.user) {
		error(401, { message: 'Unauthorized' });
	}

	if (!serverFeatureEnabled('filemanager')) {
		error(404, { message: 'This feature is disabled.' });
	}

	const path = url.searchParams.get('path');

	if (!path) {
		error(400, { message: 'A file path is required.' });
	}

	const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);
	let target: string | null = null;

	try {
		target = await adapter.getFileDownloadUrl(params.id, path);
	} catch (cause) {
		throwAdapterError(cause);
	}

	if (!target) {
		error(501, { message: 'This adapter does not expose file downloads.' });
	}

	const response = await fetchSafeDownload(target, 'file');

	return downloadResponse(response, filename(path), 'file');
};
