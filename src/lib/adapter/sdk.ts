import { FetchTimeoutError, fetchWithTimeout } from '#lib/http.ts';

export const ADAPTER_CONTRACT_VERSION = 1;

export type AdapterCapabilities = {
	servers: {
		list: boolean;
		create: boolean;
		update: boolean;
		delete: boolean;
		suspend: boolean;
		power: boolean;
	};
	console: {
		commands: boolean;
		history: boolean;
		websocket: boolean;
	};
	files: {
		read: boolean;
		write: boolean;
		upload: boolean;
		manage: boolean;
	};
	allocations: boolean;
	backups: boolean;
	databases: boolean;
	schedules: boolean;
	startup: boolean;
	subusers: boolean;
	activities: boolean;
	resources: boolean;
	accounts: {
		link: boolean;
		create: boolean;
		delete: boolean;
	};
	nodes: {
		list: boolean;
		update: boolean;
	};
};

export const DEFAULT_SERVER_LIMITS = {
	cpu: 100,
	memory: 2048,
	disk: 10240,
} as const;

export type CreateServer = {
	name: string;
	description?: string;
	node?: string;
	ram?: number;
	disk?: number;
	cpu?: number;
	databases?: number;
	allocations?: number;
	softwareGroup?: number;
	software?: number;
	variables?: Record<string, string>;
	image?: string;
	startup?: string;
	ownerId?: string;
};

export type Node = {
	id: string;
	name: string;
	memory: { allocated: number; limit: number };
	disk: { allocated: number; limit: number };
	servers: number;
	allocations: number;
	available: boolean;
	reason?: string;
	deploymentEnabled?: boolean;
	maintenanceEnabled?: boolean;
};

export type AutoStartBehavior = 'always' | 'unless-stopped' | 'never';

export type UpdateServer = {
	name?: string;
	description?: string;
	ram?: number;
	disk?: number;
	cpu?: number;
	databases?: number;
	allocations?: number;
	autoStart?: AutoStartBehavior;
	autoKillEnabled?: boolean;
	autoKillSeconds?: number;
	timezone?: string | null;
};

export type UpdateNode = {
	deploymentEnabled?: boolean;
	maintenanceEnabled?: boolean;
	memory?: number;
	disk?: number;
	allocations?: number;
};

export type ServerStatus = 'running' | 'starting' | 'stopping' | 'offline' | 'installing' | 'suspended' | 'unknown';

export type ServerState = ServerStatus;

export type ServerAction = 'start' | 'stop' | 'restart' | 'kill';

export type ResourceLimits = {
	ram: number;
	disk: number;
	cpu: number;
};

export type ResourceUsage = {
	ram: number;
	disk: number;
	cpu: number;
	uptime: number;
	state?: ServerStatus;
};

export type WebsocketCredentials = {
	url: string;
	token: string;
};

export type Server = {
	id: string;
	name: string;
	identifier: string;
	description: string;
	node: string;
	image: string;
	version: string;
	state: ServerStatus;
	cpu: { used: number; limit: number };
	memory: { used: number; limit: number };
	disk: { used: number; limit: number };
	databaseLimit?: number;
	allocationLimit?: number;
	actions: ServerAction[];
	ownerId?: string;
	autoStart?: AutoStartBehavior;
	autoKillEnabled?: boolean;
	autoKillSeconds?: number;
	timezone?: string | null;
};

export type User = {
	id: string;
	username: string;
	email: string;
	isAdmin: boolean;
};

export type SoftwareGroup = {
	id: number;
	name: string;
	description: string | null;
};

export type Software = {
	id: number;
	groupId: number;
	name: string;
	description: string | null;
	versions: SoftwareVersion[];
};

export type SoftwareVersion = {
	id: string;
	name: string;
	latest: boolean;
};

export type SoftwareVariable = {
	key: string;
	name: string;
	description: string;
	defaultValue: string;
	editable: boolean;
};

export type ConsoleLine = {
	time: string;
	level: 'INFO' | 'WARN' | 'ERROR' | 'OUT';
	text: string;
};

export type PanelScope = 'app' | 'server';

export type PanelField = {
	name: string;
	label: string;
	type: 'text' | 'textarea' | 'number' | 'select' | 'checkbox';
	placeholder?: string;
	value?: string | number | boolean;
	options?: Array<{ label: string; value: string }>;
	required?: boolean;
	help?: string;
};

export type PanelStat = {
	label: string;
	value: string;
	detail?: string;
};

export type PanelButton = {
	actionId: string;
	label: string;
	kind?: 'primary' | 'secondary' | 'danger';
};

export type PanelBlock =
	| { type: 'text'; title?: string; body: string }
	| {
			type: 'alert';
			tone: 'info' | 'success' | 'warning' | 'error';
			title?: string;
			body: string;
	  }
	| { type: 'stats'; items: PanelStat[] }
	| { type: 'table'; columns: string[]; rows: string[][] }
	| { type: 'actions'; actions: PanelButton[] }
	| {
			type: 'form';
			actionId: string;
			submitLabel?: string;
			fields: PanelField[];
	  };

export type PanelPage = {
	id: string;
	path: string;
	label: string;
	title?: string;
	description?: string;
	navGroup?: string;
	icon?: string;
	order?: number;
	hidden?: boolean;
	blocks: PanelBlock[];
};

export type PanelBlueprint = {
	pages: PanelPage[];
};

export type PanelActionRequest = {
	scope: PanelScope;
	serverId?: string;
	pageId?: string;
	promptId?: string;
	actionId: string;
	values?: Record<string, string | number | boolean | null>;
};

export type PanelPrompt = {
	id: string;
	scope: PanelScope;
	serverId?: string;
	title: string;
	message: string;
	tone?: 'info' | 'warning' | 'danger';
	link?: { label: string; href: string };
	confirmLabel?: string;
	cancelLabel?: string;
	actionId?: string;
	href?: string;
	external?: boolean;
	dismissible?: boolean;
};

export type PanelActionResult = {
	prompt?: PanelPrompt;
	prompts?: PanelPrompt[];
	redirect?: string;
	external?: boolean;
	message?: string;
	refresh?: boolean;
};

export type ConsoleEvent =
	| { type: 'output'; data: string }
	| { type: 'status'; status: ServerStatus }
	| { type: 'stats'; usage: ResourceUsage }
	| { type: 'prompt'; prompts: PanelPrompt[] }
	| { type: 'error'; message: string };

export type FileAction = 'open' | 'edit' | 'download' | 'copy' | 'compress' | 'decompress' | 'delete';

export type FileEntry = {
	name: string;
	type: 'file' | 'dir';
	size: number | null;
	modified: string;
	content?: string;
	actions?: FileAction[];
};

export type FileSystem = {
	tree: Record<string, FileEntry[]>;
};

export type UploadFile = {
	name: string;
	size: number;
	content?: string | Uint8Array;
};

export type Allocation = {
	id: string;
	ip: string;
	port: number;
	primary: boolean;
	notes: string | null;
	actions?: ('primary' | 'delete')[];
};

export type CreateBackup = {
	name?: string;
	ignoredFiles?: string[];
};

export type Backup = {
	id: string;
	name: string;
	size: number;
	createdAt: string;
	status: 'completed' | 'running' | 'failed';
	actions?: ('download' | 'restore' | 'delete' | 'abort')[];
};

export type CreateDatabase = {
	name: string;
	connectionsLimit?: number;
};

export type Database = {
	id: string;
	name: string;
	host: string;
	port: number;
	username: string;
	actions?: ('delete' | 'rotate-password')[];
};

export type ScheduleAction = 'restart' | 'stop' | 'start' | 'save-all' | 'backup run' | (string & {});

export type CreateSchedule = {
	name: string;
	cron: string;
	action: ScheduleAction;
	enabled?: boolean;
};

export type UpdateSchedule = {
	name?: string;
	cron?: string;
	action?: ScheduleAction;
	enabled?: boolean;
};

export type Schedule = {
	id: string;
	name: string;
	cron: string;
	action: ScheduleAction;
	enabled: boolean;
	lastRun: string | null;
	nextRun: string;
	actions?: ('toggle' | 'delete')[];
};

export type StartupVariable = {
	key: string;
	name: string;
	description: string;
	value: string;
	editable: boolean;
};

export type Startup = {
	image: string;
	command: string;
	variables: StartupVariable[];
};

export type UpdateStartup = {
	variables: Array<{ key: string; value: string }>;
	command?: string;
	image?: string;
};

export type ResourceHistoryPoint = {
	time: string;
	cpu: number;
	memory: number;
	disk: number;
};

export type Subuser = {
	id: string;
	username: string;
	email: string;
	permissions: string[];
	addedAt: string;
	actions?: ('update' | 'delete')[];
};

export type CreateSubuser = {
	email: string;
	permissions?: string[];
};

export type UpdateSubuser = {
	permissions: string[];
};

export type PermissionOption = {
	key: string;
	description: string;
};

export type PermissionGroup = {
	key: string;
	description: string;
	permissions: PermissionOption[];
};

export type Activity = {
	id: string;
	actor: string;
	event: string;
	detail: string;
	ip: string;
	timestamp: string;
};

export const PANEL_ERROR_CODES = [
	'UNAUTHORIZED',
	'NOT_FOUND',
	'VALIDATION',
	'RATE_LIMITED',
	'UNSUPPORTED',
	'NETWORK',
	'UNKNOWN',
] as const;

export type PanelErrorCode = (typeof PANEL_ERROR_CODES)[number];

export class AdapterError extends Error {
	constructor(
		message: string,
		public readonly code: PanelErrorCode = 'UNKNOWN',
		public readonly statusCode?: number,
	) {
		super(message);
		this.name = 'AdapterError';
	}
}

export function errorForStatus(status: number): PanelErrorCode {
	if (status === 401 || status === 403) return 'UNAUTHORIZED';
	if (status === 404) return 'NOT_FOUND';
	if (status === 400 || status === 422) return 'VALIDATION';
	if (status === 429) return 'RATE_LIMITED';
	return 'UNKNOWN';
}

export const MEGABYTE = 1024 * 1024;

export const POWER_ACTIONS: ReadonlySet<string> = new Set(['start', 'stop', 'restart', 'kill']);

export const FILES_ROOT = '/home/container';

export const CLIENT_ADAPTER_METHODS = [
	'getServers',
	'getServer',
	'getNodes',
	'updateServer',
	'deleteServer',
	'listSoftwares',
	'listSoftwareGroups',
	'getSoftwareVariables',
	'startServer',
	'stopServer',
	'restartServer',
	'killServer',
	'reinstallServer',
	'sendCommand',
	'getConsole',
	'getResources',
	'getResourcesHistory',
	'getPanelPrompts',
	'runPanelAction',
	'listAllocations',
	'createAllocation',
	'deleteAllocation',
	'setPrimaryAllocation',
	'listBackups',
	'createBackup',
	'abortBackup',
	'deleteBackup',
	'restoreBackup',
	'listDatabases',
	'createDatabase',
	'rotateDatabasePassword',
	'deleteDatabase',
	'listSchedules',
	'createSchedule',
	'updateSchedule',
	'deleteSchedule',
	'getStartup',
	'updateStartup',
	'listSubusers',
	'createSubuser',
	'updateSubuser',
	'deleteSubuser',
	'listActivities',
	'getFileSystem',
	'listFiles',
	'readFile',
	'writeFile',
	'createFile',
	'createDirectory',
	'chmodFiles',
	'deleteFiles',
	'copyFile',
	'compressFiles',
	'decompressFile',
	'uploadFiles',
] as const;

export type ClientAdapterMethod = (typeof CLIENT_ADAPTER_METHODS)[number];

const MAX_READ_FILE_BYTES = 10 * 1024 * 1024;

export async function readResponseTextCapped(response: Response): Promise<string> {
	const declared = Number(response.headers.get('content-length') ?? 0);
	if (declared > MAX_READ_FILE_BYTES) {
		throw new AdapterError('That file is too large to edit here (10 MB max). Download it instead.', 'VALIDATION');
	}

	const reader = response.body?.getReader();
	if (!reader) {
		const text = await response.text();
		if (new TextEncoder().encode(text).byteLength > MAX_READ_FILE_BYTES) {
			throw new AdapterError('That file is too large to edit here (10 MB max). Download it instead.', 'VALIDATION');
		}
		return text;
	}

	const decoder = new TextDecoder();
	const chunks: string[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > MAX_READ_FILE_BYTES) {
			await reader.cancel().catch(() => undefined);
			throw new AdapterError('That file is too large to edit here (10 MB max). Download it instead.', 'VALIDATION');
		}
		chunks.push(decoder.decode(value, { stream: true }));
	}
	chunks.push(decoder.decode());
	return chunks.join('');
}
