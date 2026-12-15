import { AdapterError, PANEL_ERROR_CODES, type PanelErrorCode } from './sdk.ts';
import type { Adapter } from '#lib/server/panel/base.ts';
import type {
	ClientAdapterMethod,
	Activity,
	Allocation,
	Backup,
	ConsoleLine,
	CreateBackup,
	CreateDatabase,
	CreateSchedule,
	CreateSubuser,
	Database,
	FileEntry,
	FileSystem,
	Node,
	PanelActionRequest,
	PanelActionResult,
	PanelPrompt,
	PanelScope,
	ResourceHistoryPoint,
	ResourceUsage,
	Schedule,
	Server,
	Software,
	SoftwareGroup,
	SoftwareVariable,
	Startup,
	Subuser,
	UpdateSchedule,
	UpdateServer,
	UpdateStartup,
	UpdateSubuser,
	UploadFile,
	User
} from './sdk.ts';

const call = async <T>(method: string, ...args: unknown[]): Promise<T> => {
	let response: Response;

	try {
		response = await fetch('/api/adapter', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ method, args })
		});
	} catch (cause) {
		throw new AdapterError('The panel request failed. Please try again.', 'NETWORK', undefined, cause);
	}

	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as
			| { message?: string; code?: string }
			| null;

		const rawCode = body?.code as PanelErrorCode | undefined;
		const code: PanelErrorCode = PANEL_ERROR_CODES.includes(rawCode as PanelErrorCode)
			? (rawCode as PanelErrorCode)
			: 'UNKNOWN';

		throw new AdapterError(
			body?.message ?? `Adapter request failed (${response.status})`,
			code,
			response.status
		);
	}

	try {
		return (await response.json()) as T;
	} catch (cause) {
		throw new AdapterError(
			'Malformed JSON response from the panel.',
			'UNKNOWN',
			response.status,
			cause
		);
	}
};

export const adapter: Pick<Adapter, ClientAdapterMethod> = {
	getServers: () => call<Server[]>('getServers'),
	getServer: (id: string) => call<Server>('getServer', id),
	getNodes: () => call<Node[]>('getNodes'),
	runPanelAction: (request: PanelActionRequest) =>
		call<PanelActionResult>('runPanelAction', request),
	updateServer: (id: string, input: UpdateServer) => call<Server>('updateServer', id, input),
	deleteServer: (id: string) => call<void>('deleteServer', id),
	listSoftwares: () => call<Software[]>('listSoftwares'),
	listSoftwareGroups: () => call<SoftwareGroup[]>('listSoftwareGroups'),
	getSoftwareVariables: (input: { softwareGroup: number; software: number }) =>
		call<SoftwareVariable[]>('getSoftwareVariables', input),

	startServer: (id: string) => call<void>('startServer', id),
	stopServer: (id: string) => call<void>('stopServer', id),
	restartServer: (id: string) => call<void>('restartServer', id),
	killServer: (id: string) => call<void>('killServer', id),
	reinstallServer: (id: string) => call<void>('reinstallServer', id),
	sendCommand: (id: string, command: string) => call<void>('sendCommand', id, command),
	getConsole: (id: string) => call<ConsoleLine[]>('getConsole', id),
	getResources: (id: string) => call<ResourceUsage>('getResources', id),
	getResourcesHistory: (id: string) => call<ResourceHistoryPoint[]>('getResourcesHistory', id),
	getPanelPrompts: (
		scope: PanelScope,
		serverId?: string,
		context?: { output?: string }
	) => call<PanelPrompt[]>('getPanelPrompts', scope, serverId, context),

	listAllocations: (id: string) => call<Allocation[]>('listAllocations', id),
	createAllocation: (id: string) => call<Allocation>('createAllocation', id),
	deleteAllocation: (id: string, allocationId: string) =>
		call<void>('deleteAllocation', id, allocationId),
	setPrimaryAllocation: (id: string, allocationId: string) =>
		call<Allocation[]>('setPrimaryAllocation', id, allocationId),

	listBackups: (id: string) => call<Backup[]>('listBackups', id),
	createBackup: (id: string, input?: CreateBackup) =>
		call<Backup>('createBackup', id, input),
	deleteBackup: (id: string, backupId: string) => call<void>('deleteBackup', id, backupId),
	restoreBackup: (id: string, backupId: string) => call<void>('restoreBackup', id, backupId),
	abortBackup: (id: string, backupId: string) => call<void>('abortBackup', id, backupId),


	listDatabases: (id: string) => call<Database[]>('listDatabases', id),
	createDatabase: (id: string, input: CreateDatabase) =>
		call<Database>('createDatabase', id, input),
	deleteDatabase: (id: string, databaseId: string) =>
		call<void>('deleteDatabase', id, databaseId),
	rotateDatabasePassword: (id: string, databaseId: string) =>
		call<string | null>('rotateDatabasePassword', id, databaseId),

	listSchedules: (id: string) => call<Schedule[]>('listSchedules', id),
	createSchedule: (id: string, input: CreateSchedule) =>
		call<Schedule>('createSchedule', id, input),
	updateSchedule: (id: string, scheduleId: string, input: UpdateSchedule) =>
		call<Schedule>('updateSchedule', id, scheduleId, input),
	deleteSchedule: (id: string, scheduleId: string) =>
		call<void>('deleteSchedule', id, scheduleId),

	getStartup: (id: string) => call<Startup>('getStartup', id),
	updateStartup: (id: string, input: UpdateStartup) =>
		call<Startup>('updateStartup', id, input),

	listSubusers: (id: string) => call<Subuser[]>('listSubusers', id),
	createSubuser: (id: string, input: CreateSubuser) =>
		call<Subuser>('createSubuser', id, input),
	updateSubuser: (id: string, subuserId: string, input: UpdateSubuser) =>
		call<Subuser>('updateSubuser', id, subuserId, input),
	deleteSubuser: (id: string, subuserId: string) =>
		call<void>('deleteSubuser', id, subuserId),

	listActivities: (id: string) => call<Activity[]>('listActivities', id),

	getFileSystem: (id: string) => call<FileSystem>('getFileSystem', id),
	listFiles: (id: string, directory: string) => call<FileEntry[]>('listFiles', id, directory),
	readFile: (id: string, path: string) => call<string>('readFile', id, path),
	writeFile: (id: string, path: string, content: string) =>
		call<void>('writeFile', id, path, content),
	createFile: (id: string, directory: string, name: string) =>
		call<FileEntry>('createFile', id, directory, name),
	createDirectory: (id: string, directory: string, name: string) =>
		call<FileEntry>('createDirectory', id, directory, name),
	deleteFiles: (id: string, paths: string[]) => call<void>('deleteFiles', id, paths),
	chmodFiles: (id: string, paths: string[], mode: string, recursive = false) =>
		call<void>('chmodFiles', id, paths, mode, recursive),
	copyFile: (id: string, from: string, to: string) => call<void>('copyFile', id, from, to),
	compressFiles: (id: string, paths: string[], name: string) =>
		call<FileEntry>('compressFiles', id, paths, name),
	decompressFile: (id: string, path: string) => call<void>('decompressFile', id, path),
	uploadFiles: (id: string, directory: string, files: UploadFile[]) =>
		call<FileEntry[]>('uploadFiles', id, directory, files)
};
