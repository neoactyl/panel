export type UploadStatus = 'queued' | 'uploading' | 'done' | 'error' | 'canceled';

const MAX_CONCURRENT_UPLOADS = 3;
const MAX_RETAINED_FINISHED = 20;

export type UploadItem = {
	id: string;
	serverId: string;
	serverName: string;
	directory: string;
	name: string;
	size: number;
	loaded: number;
	status: UploadStatus;
	error: string;
	startedAt: number;
};

type CompleteListener = (item: UploadItem) => void;

let items = $state<UploadItem[]>([]);
let sequence = 0;

const requests = new Map<string, XMLHttpRequest>();
const pendingFiles = new Map<string, File>();
const listeners = new Map<string, Set<CompleteListener>>();

const pruneFinished = () => {
	const finished = items.filter((item) => item.status !== 'queued' && item.status !== 'uploading');
	if (finished.length > MAX_RETAINED_FINISHED) {
		const remove = new Set(finished.slice(0, finished.length - MAX_RETAINED_FINISHED).map((item) => item.id));
		items = items.filter((item) => !remove.has(item.id));
	}
};

const pumpQueue = () => {
	let active = items.filter((item) => item.status === 'uploading').length;
	for (const item of items) {
		if (active >= MAX_CONCURRENT_UPLOADS) break;
		if (item.status !== 'queued') continue;
		const file = pendingFiles.get(item.id);
		if (!file) continue;
		pendingFiles.delete(item.id);
		active += 1;
		launch(item.id, file);
	}
};

const find = (id: string) => items.find((item) => item.id === id);

const update = (id: string, patch: Partial<UploadItem>) => {
	const item = find(id);
	if (item) Object.assign(item, patch);
};

const snapshot = (item: UploadItem): UploadItem => ({ ...item });

const emitComplete = (item: UploadItem) => {
	for (const listener of listeners.get(item.serverId) ?? []) {
		try {
			listener(snapshot(item));
		} catch (cause) {
			console.error('Upload completion listener failed', cause);
		}
	}
};

const launch = (id: string, file: File) => {
	const item = find(id);
	if (!item) return;
	update(id, { status: 'uploading' });

	const xhr = new XMLHttpRequest();
	const params = new URLSearchParams({
		directory: item.directory,
		filename: item.name
	});

	requests.set(id, xhr);

	xhr.open(
		'POST',
		`/api/servers/${encodeURIComponent(item.serverId)}/files/upload?${params.toString()}`
	);
	xhr.responseType = 'json';
	xhr.setRequestHeader('Content-Type', 'application/octet-stream');

	xhr.upload.onprogress = (event) => {
		if (!event.lengthComputable) return;
		update(id, { loaded: Math.min(event.loaded, item.size || event.total) });
	};

	xhr.onload = () => {
		requests.delete(id);

		const body = (xhr.response ?? null) as { message?: string; uploaded?: string } | null;

		if (xhr.status >= 200 && xhr.status < 300) {
			const finished = find(id);
			update(id, { loaded: finished?.size ?? finished?.loaded ?? 0, status: 'done', error: '' });

			const latest = find(id);
			if (latest) emitComplete(latest);
			pruneFinished();
			pumpQueue();
			return;
		}

		update(id, {
			status: 'error',
			error: body?.message ?? `Upload failed (${xhr.status}).`
		});
		pruneFinished();
		pumpQueue();
	};

	xhr.onerror = () => {
		requests.delete(id);
		update(id, { status: 'error', error: 'The upload connection was interrupted.' });
		pruneFinished();
		pumpQueue();
	};

	xhr.onabort = () => {
		requests.delete(id);
		update(id, { status: 'canceled', error: 'Upload canceled.' });
		pruneFinished();
		pumpQueue();
	};

	xhr.send(file);
};

export const uploads = {
	get items(): UploadItem[] {
		return items;
	},

	get activeCount(): number {
		return items.filter((item) => item.status === 'uploading').length;
	},

	get finishedCount(): number {
		return items.filter((item) => item.status !== 'uploading').length;
	},

	enqueue(input: { serverId: string; serverName: string; directory: string; files: File[] }) {
		const ids: string[] = [];

		for (const file of input.files) {
			const item: UploadItem = {
				id: `upload-${Date.now()}-${sequence++}`,
				serverId: input.serverId,
				serverName: input.serverName,
				directory: input.directory,
				name: file.name,
				size: file.size,
				loaded: 0,
				status: 'queued',
				error: '',
				startedAt: Date.now()
			};

			items.push(item);
			ids.push(item.id);
			pendingFiles.set(item.id, file);
		}

		pumpQueue();
		return ids;
	},

	cancel(id: string) {
		if (pendingFiles.delete(id)) {
			update(id, { status: 'canceled', error: 'Upload canceled.' });
			pruneFinished();
			return;
		}
		requests.get(id)?.abort();
	},

	dismiss(id: string) {
		pendingFiles.delete(id);
		const request = requests.get(id);
		if (request) {
			requests.delete(id);
			request.abort();
		}

		items = items.filter((item) => item.id !== id);
	},

	dismissFinished() {
		items = items.filter(
			(item) => item.status === 'uploading' || item.status === 'queued'
		);
	},

	dismissAll() {
		for (const request of requests.values()) request.abort();
		requests.clear();
		pendingFiles.clear();
		items = [];
	},

	onComplete(serverId: string, listener: CompleteListener) {
		const set = listeners.get(serverId) ?? new Set<CompleteListener>();
		set.add(listener);
		listeners.set(serverId, set);

		return () => {
			set.delete(listener);
			if (set.size === 0) listeners.delete(serverId);
		};
	}
};
