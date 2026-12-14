export const safeExternalUrl = (value: unknown): string => {
	if (typeof value !== 'string') return '#';

	const trimmed = value.trim();
	if (!trimmed) return '#';

	try {
		const url = new URL(trimmed);
		return url.protocol === 'https:' || url.protocol === 'http:' ? trimmed : '#';
	} catch {
		return trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : '#';
	}
};

export const safeInternalPath = (value: unknown): string | null => {
	if (typeof value !== 'string') return null;

	const trimmed = value.trim();
	return trimmed.startsWith('/') && !trimmed.startsWith('//') ? trimmed : null;
};
