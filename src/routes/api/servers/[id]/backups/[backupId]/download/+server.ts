import { error } from '@sveltejs/kit';
import { throwAdapterError } from '#lib/server/adapter-error.ts';
import { getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import { serverFeatureEnabled } from '#lib/server/config/settings.ts';
import { downloadResponse, fetchSafeDownload, sanitizeDownloadFilename } from '#lib/server/downloads.ts';
import type { RequestHandler } from './$types';

const filename = (value: string) => sanitizeDownloadFilename(value) || 'backup';

export const GET: RequestHandler = async ({ params, locals, url }) => {
	if (!locals.session || !locals.user) {
		error(401, { message: 'Unauthorized' });
	}

	if (!serverFeatureEnabled('backups')) {
		error(404, { message: 'This feature is disabled.' });
	}

	const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);
	let target: string | null = null;

	try {
		target = await adapter.getBackupDownloadUrl(params.id, params.backupId);
	} catch (cause) {
		throwAdapterError(cause);
	}

	if (!target) {
		error(501, { message: 'This adapter does not expose backup downloads.' });
	}

	const response = await fetchSafeDownload(target, 'backup');

	return downloadResponse(response, filename(url.searchParams.get('name') ?? 'backup'), 'backup');
};
