import { FetchTimeoutError, fetchWithTimeout } from '#lib/http.ts';
import { ADAPTER_CONTRACT_VERSION, AdapterError, errorForStatus, type Activity, type AdapterCapabilities, type Allocation, type Backup, type ConsoleLine, type CreateBackup, type CreateDatabase, type CreateSchedule, type CreateServer, type CreateSubuser, type Database, type FileEntry, type FileSystem, type Node, type PanelActionRequest, type PanelActionResult, type PanelBlueprint, type PanelPrompt, type PanelScope, type PermissionGroup, type ResourceHistoryPoint, type ResourceUsage, type Schedule, type Server, type Software, type SoftwareGroup, type SoftwareVariable, type Startup, type Subuser, type UpdateNode, type UpdateSchedule, type UpdateServer, type UpdateStartup, type UpdateSubuser, type UploadFile, type User, type WebsocketCredentials } from '#lib/adapter/sdk.ts';

const MAX_READ_FILE_BYTES = 10 * 1024 * 1024;

const READ_TOO_LARGE_MESSAGE = 'That file is too large to edit here (10 MB max). Download it instead.';

export type PanelFetchOptions = {
	detailFromBody?: (body: unknown) => string | undefined;
	fallbackMessage?: (status: number, statusText: string) => string;
	unreachableMessage?: string;
	skipAuth?: boolean;
};

export abstract class Adapter {
	readonly url: URL;
	readonly contractVersion = ADAPTER_CONTRACT_VERSION;
	#token: string;

	abstract readonly capabilities: AdapterCapabilities;

	protected get token(): string {
		return this.#token;
	}

	#cache = new Map<string, { expires: number; promise: Promise<unknown> }>();

	constructor(url: string, token: string) {
		this.url = new URL(url);
		this.#token = token;
	}

	protected async cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
		const hit = this.#cache.get(key);
		if (hit && hit.expires > Date.now()) return hit.promise as Promise<T>;

		if (this.#cache.size > 500) {
			const now = Date.now();
			for (const [entryKey, entry] of this.#cache) {
				if (entry.expires <= now) this.#cache.delete(entryKey);
			}
			if (this.#cache.size > 500) this.#cache.clear();
		}

		const promise = load();
		this.#cache.set(key, { expires: Date.now() + ttl, promise });

		try {
			return await promise;
		} catch (cause) {
			if (this.#cache.get(key)?.promise === promise) this.#cache.delete(key);
			throw cause;
		}
	}

	protected invalidateCache(key: string): void {
		this.#cache.delete(key);
	}

	protected invalidateCachePrefix(prefix: string): void {
		for (const key of this.#cache.keys()) {
			if (key.startsWith(prefix)) this.#cache.delete(key);
		}
	}

	protected async mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
		const results = new Array<R>(items.length);
		let next = 0;

		const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
			for (;;) {
				const index = next++;
				if (index >= items.length) return;
				const item = items[index];
				if (item === undefined) return;
				results[index] = await fn(item);
			}
		});

		await Promise.all(workers);
		return results;
	}

	protected async readResponseTextCapped(response: Response): Promise<string> {
		const declared = Number(response.headers.get('content-length') ?? 0);
		if (declared > MAX_READ_FILE_BYTES) {
			throw new AdapterError(READ_TOO_LARGE_MESSAGE, 'VALIDATION');
		}

		const reader = response.body?.getReader();
		if (!reader) {
			const text = await response.text();
			if (new TextEncoder().encode(text).byteLength > MAX_READ_FILE_BYTES) {
				throw new AdapterError(READ_TOO_LARGE_MESSAGE, 'VALIDATION');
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
				throw new AdapterError(READ_TOO_LARGE_MESSAGE, 'VALIDATION');
			}
			chunks.push(decoder.decode(value, { stream: true }));
		}
		chunks.push(decoder.decode());
		return chunks.join('');
	}

	protected async fetchPanel(
		path: string,
		init: RequestInit = {},
		options: PanelFetchOptions = {},
	): Promise<Response> {
		const endpoint = new URL(path, this.url);
		const headers = new Headers(init.headers);

		if (!options.skipAuth) {
			headers.set('Authorization', `Bearer ${this.#token}`);
		}

		let response: Response;

		try {
			response = await fetchWithTimeout(endpoint, { ...init, headers });
		} catch (cause) {
			if (cause instanceof FetchTimeoutError) {
				throw new AdapterError(cause.message, 'NETWORK', undefined, cause);
			}

			throw new AdapterError(
				options.unreachableMessage ?? 'The panel could not be reached.',
				'NETWORK',
				undefined,
				cause,
			);
		}

		if (!response.ok) {
			const body: unknown = await response.json().catch(() => null);
			const detail = options.detailFromBody?.(body);
			const fallback =
				options.fallbackMessage?.(response.status, response.statusText) ??
				`Adapter request failed: ${response.status} ${response.statusText}`;

			throw new AdapterError(detail ?? fallback, errorForStatus(response.status), response.status);
		}

		return response;
	}

	protected async parsePanelJson<T>(
		response: Response,
		malformedMessage = 'Malformed JSON response',
	): Promise<T> {
		if (response.status === 204) {
			return undefined as T;
		}

		try {
			return (await response.json()) as T;
		} catch (cause) {
			throw new AdapterError(malformedMessage, 'UNKNOWN', response.status, cause);
		}
	}

	protected async request<T>(
		path: string,
		init: RequestInit = {},
		options: PanelFetchOptions = {},
	): Promise<T> {
		const response = await this.fetchPanel(path, init, options);
		return this.parsePanelJson(response);
	}

	protected unsupported(method: string): never {
		throw new AdapterError(`${method} is not supported by this adapter`, 'UNSUPPORTED');
	}

	abstract connect(): Promise<boolean>;
	abstract getServers(panelUserId?: string): Promise<Server[]>;
	abstract getServer(id: string): Promise<Server>;
	abstract createServer(input: CreateServer): Promise<Server>;
	abstract listSoftwares(): Promise<Software[]>;
	abstract listSoftwareGroups(): Promise<SoftwareGroup[]>;

	async getSoftwareVariables(_input: { softwareGroup: number; software: number }): Promise<SoftwareVariable[]> {
		this.unsupported('getSoftwareVariables');
	}

	async getNodes(): Promise<Node[]> {
		this.unsupported('getNodes');
	}

	async refreshCatalog(): Promise<void> {}

	async getPanelBlueprint(_scope: PanelScope, _serverId?: string): Promise<PanelBlueprint> {
		this.unsupported('getPanelBlueprint');
	}

	async getPanelPrompts(
		_scope: PanelScope,
		_serverId?: string,
		_context?: { output?: string },
	): Promise<PanelPrompt[]> {
		this.unsupported('getPanelPrompts');
	}

	async getCurrentUser(): Promise<User> {
		this.unsupported('getCurrentUser');
	}

	async runPanelAction(_request: PanelActionRequest): Promise<PanelActionResult> {
		this.unsupported('runPanelAction');
	}

	protected eulaPrompt(serverId: string): PanelPrompt {
		return {
			id: `minecraft-eula:${serverId}`,
			scope: 'server',
			serverId,
			title: 'Minecraft EULA required',
			message:
				'This server stopped because the Minecraft EULA has not been accepted. You must agree to the Minecraft EULA before it can start.',
			tone: 'warning',
			link: {
				label: 'Minecraft EULA',
				href: 'https://www.minecraft.net/en-us/eula',
			},
			confirmLabel: 'Accept & start',
			cancelLabel: 'Later',
			actionId: 'accept',
			dismissible: true,
		};
	}

	protected async getEulaPrompts(
		scope: PanelScope,
		serverId: string | undefined,
		context: { output?: string } | undefined,
		readEulaFile: (serverId: string) => Promise<string | null>,
	): Promise<PanelPrompt[]> {
		if (scope !== 'server' || !serverId) return [];

		const output = context?.output;
		const mentionsEula = output
			? /you need to agree to the eula|go to eula\.txt|agree to the eula/i.test(output)
			: false;

		// Live output is checked line by line, so avoid a file read for every
		// unrelated console line.
		if (output && !mentionsEula) return [];

		let content: string | null = null;

		try {
			content = await readEulaFile(serverId);
		} catch {
			content = null;
		}

		if (content !== null && /eula\s*=\s*true/i.test(content)) return [];

		// Without live output this is a page-load check. Only prompt when an
		// unaccepted eula.txt exists, which catches servers that stopped for the
		// EULA before the console was ever opened.
		if (!output && content === null) return [];

		return [this.eulaPrompt(serverId)];
	}

	protected async acceptEulaIfRequested(
		request: PanelActionRequest,
	): Promise<PanelActionResult | null> {
		if (
			request.scope !== 'server' ||
			!request.serverId ||
			!request.promptId?.startsWith('minecraft-eula') ||
			request.actionId !== 'accept'
		) {
			return null;
		}

		await this.writeFile(request.serverId, '/eula.txt', 'eula=true\n');

		try {
			await this.startServer(request.serverId);
		} catch (cause) {
			if (!(cause instanceof AdapterError) || !/already|running|starting/i.test(cause.message)) {
				throw cause;
			}
		}

		return {
			message: 'EULA accepted. Starting server.',
			refresh: true,
		};
	}

	async getServerOwner(_id: string): Promise<string | null> {
		return null;
	}

	async updateServer(_id: string, _input: UpdateServer): Promise<Server> {
		this.unsupported('updateServer');
	}

	async updateNode(_id: string, _input: UpdateNode): Promise<Node> {
		this.unsupported('updateNode');
	}

	async deleteServer(_id: string): Promise<void> {
		this.unsupported('deleteServer');
	}

	async suspendServer(_id: string): Promise<void> {
		this.unsupported('suspendServer');
	}

	async unsuspendServer(_id: string): Promise<void> {
		this.unsupported('unsuspendServer');
	}

	async startServer(_id: string): Promise<void> {
		this.unsupported('startServer');
	}

	async stopServer(_id: string): Promise<void> {
		this.unsupported('stopServer');
	}

	async restartServer(_id: string): Promise<void> {
		this.unsupported('restartServer');
	}

	async killServer(_id: string): Promise<void> {
		this.unsupported('killServer');
	}

	async reinstallServer(_id: string): Promise<void> {
		this.unsupported('reinstallServer');
	}

	async sendCommand(_id: string, _command: string): Promise<void> {
		this.unsupported('sendCommand');
	}

	async getConsole(_id: string): Promise<ConsoleLine[]> {
		this.unsupported('getConsole');
	}

	async getResources(_id: string): Promise<ResourceUsage> {
		this.unsupported('getResources');
	}

	async getResourcesHistory(_id: string): Promise<ResourceHistoryPoint[]> {
		this.unsupported('getResourcesHistory');
	}

	async abortBackup(_id: string, _backupId: string): Promise<void> {
		this.unsupported('abortBackup');
	}

	async rotateDatabasePassword(_id: string, _databaseId: string): Promise<string | null> {
		this.unsupported('rotateDatabasePassword');
	}

	async chmodFiles(_id: string, _paths: string[], _mode: string, _recursive = false): Promise<void> {
		this.unsupported('chmodFiles');
	}

	async getWebsocket(_id: string): Promise<WebsocketCredentials> {
		this.unsupported('getWebsocket');
	}

	async listAllocations(_id: string): Promise<Allocation[]> {
		this.unsupported('listAllocations');
	}

	async createAllocation(_id: string): Promise<Allocation> {
		this.unsupported('createAllocation');
	}

	async deleteAllocation(_id: string, _allocationId: string): Promise<void> {
		this.unsupported('deleteAllocation');
	}

	async setPrimaryAllocation(_id: string, _allocationId: string): Promise<Allocation[]> {
		this.unsupported('setPrimaryAllocation');
	}

	async listBackups(_id: string): Promise<Backup[]> {
		this.unsupported('listBackups');
	}

	async createBackup(_id: string, _input?: CreateBackup): Promise<Backup> {
		this.unsupported('createBackup');
	}

	async deleteBackup(_id: string, _backupId: string): Promise<void> {
		this.unsupported('deleteBackup');
	}

	async restoreBackup(_id: string, _backupId: string): Promise<void> {
		this.unsupported('restoreBackup');
	}

	async getBackupDownloadUrl(_id: string, _backupId: string): Promise<string | null> {
		return null;
	}

	async getFileDownloadUrl(_id: string, _path: string): Promise<string | null> {
		return null;
	}

	async listDatabases(_id: string): Promise<Database[]> {
		this.unsupported('listDatabases');
	}

	async createDatabase(_id: string, _input: CreateDatabase): Promise<Database> {
		this.unsupported('createDatabase');
	}

	async deleteDatabase(_id: string, _databaseId: string): Promise<void> {
		this.unsupported('deleteDatabase');
	}

	async listSchedules(_id: string): Promise<Schedule[]> {
		this.unsupported('listSchedules');
	}

	async createSchedule(_id: string, _input: CreateSchedule): Promise<Schedule> {
		this.unsupported('createSchedule');
	}

	async updateSchedule(_id: string, _scheduleId: string, _input: UpdateSchedule): Promise<Schedule> {
		this.unsupported('updateSchedule');
	}

	async deleteSchedule(_id: string, _scheduleId: string): Promise<void> {
		this.unsupported('deleteSchedule');
	}

	async getStartup(_id: string): Promise<Startup> {
		this.unsupported('getStartup');
	}

	async updateStartup(_id: string, _input: UpdateStartup): Promise<Startup> {
		this.unsupported('updateStartup');
	}

	async listPermissionGroups(): Promise<PermissionGroup[]> {
		this.unsupported('listPermissionGroups');
	}

	async listSubusers(_id: string): Promise<Subuser[]> {
		this.unsupported('listSubusers');
	}

	async createSubuser(_id: string, _input: CreateSubuser): Promise<Subuser> {
		this.unsupported('createSubuser');
	}

	async updateSubuser(_id: string, _subuserId: string, _input: UpdateSubuser): Promise<Subuser> {
		this.unsupported('updateSubuser');
	}

	async deleteSubuser(_id: string, _subuserId: string): Promise<void> {
		this.unsupported('deleteSubuser');
	}

	async deleteUser(_userId: string): Promise<void> {
		this.unsupported('deleteUser');
	}

	async listActivities(_id: string): Promise<Activity[]> {
		this.unsupported('listActivities');
	}

	async getFileSystem(_id: string): Promise<FileSystem> {
		this.unsupported('getFileSystem');
	}

	async listFiles(_id: string, _directory: string): Promise<FileEntry[]> {
		this.unsupported('listFiles');
	}

	async readFile(_id: string, _path: string): Promise<string> {
		this.unsupported('readFile');
	}

	async writeFile(_id: string, _path: string, _content: string): Promise<void> {
		this.unsupported('writeFile');
	}

	async createFile(_id: string, _directory: string, _name: string): Promise<FileEntry> {
		this.unsupported('createFile');
	}

	async createDirectory(_id: string, _directory: string, _name: string): Promise<FileEntry> {
		this.unsupported('createDirectory');
	}

	async deleteFiles(_id: string, _paths: string[]): Promise<void> {
		this.unsupported('deleteFiles');
	}

	async renameFile(_id: string, _from: string, _to: string): Promise<void> {
		this.unsupported('renameFile');
	}

	async copyFile(_id: string, _from: string, _to: string): Promise<void> {
		this.unsupported('copyFile');
	}

	async compressFiles(_id: string, _paths: string[], _name: string): Promise<FileEntry> {
		this.unsupported('compressFiles');
	}

	async decompressFile(_id: string, _path: string): Promise<void> {
		this.unsupported('decompressFile');
	}

	async uploadFiles(_id: string, _directory: string, _files: UploadFile[]): Promise<FileEntry[]> {
		this.unsupported('uploadFiles');
	}

	async downloadToServer(_id: string, _directory: string, _filename: string, _url: string): Promise<FileEntry> {
		this.unsupported('downloadToServer');
	}
}

const REQUIRED_METHODS = [
	'connect',
	'getServers',
	'getServer',
	'createServer',
	'listSoftwares',
	'listSoftwareGroups',
] as const;

const CAPABILITY_GROUPS = {
	servers: ['list', 'create', 'update', 'delete', 'suspend', 'power'],
	console: ['commands', 'history', 'websocket'],
	files: ['read', 'write', 'upload', 'manage'],
	accounts: ['link', 'create', 'delete'],
} as const;

const FLAG_CAPABILITIES = [
	'allocations',
	'backups',
	'databases',
	'schedules',
	'startup',
	'subusers',
	'activities',
	'resources',
] as const;

export const assertAdapterContract = (candidate: unknown): Adapter => {
	if (!(candidate instanceof Adapter)) {
		throw new AdapterError('Panel adapter must extend the Adapter base class.', 'VALIDATION');
	}

	if (candidate.contractVersion !== ADAPTER_CONTRACT_VERSION) {
		throw new AdapterError(
			`Panel adapter contract v${candidate.contractVersion} is not supported (expected v${ADAPTER_CONTRACT_VERSION}).`,
			'VALIDATION',
		);
	}

	for (const method of REQUIRED_METHODS) {
		if (typeof candidate[method] !== 'function') {
			throw new AdapterError(`Panel adapter is missing the required "${method}" method.`, 'VALIDATION');
		}
	}

	for (const [group, keys] of Object.entries(CAPABILITY_GROUPS)) {
		const capabilities = candidate.capabilities?.[group as keyof typeof CAPABILITY_GROUPS] as
			Record<string, unknown> | undefined;
		if (!capabilities || typeof capabilities !== 'object') {
			throw new AdapterError(`Panel adapter is missing the "${group}" capability group.`, 'VALIDATION');
		}

		for (const key of keys) {
			if (typeof capabilities[key] !== 'boolean') {
				throw new AdapterError(`Panel adapter capability "${group}.${key}" must be a boolean.`, 'VALIDATION');
			}
		}
	}

	for (const capability of FLAG_CAPABILITIES) {
		if (typeof candidate.capabilities?.[capability] !== 'boolean') {
			throw new AdapterError(`Panel adapter capability "${capability}" must be a boolean.`, 'VALIDATION');
		}
	}

	return candidate;
};
