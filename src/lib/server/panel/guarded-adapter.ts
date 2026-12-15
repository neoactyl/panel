import { error } from '@sveltejs/kit';
import {
	AdapterError,
	type CreateServer,
	type PanelActionRequest,
	type PanelScope,
	type Server
} from '#lib/adapter/sdk.ts';
import { assertAdapterContract, type Adapter } from './base.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import { getServerBillingAccess } from '#lib/server/billing/access.ts';
import { getPanelConfig, getSettingsVersion } from '#lib/server/config/settings.ts';
import {
	DEFAULT_PANEL_ADAPTER,
	describePanelAdapterConfigProblem,
	findPanelAdapter
} from '#lib/adapter/registry.ts';
import { createPanelAdapter } from './create-panel-adapter.ts';
import {
	deleteServerOwner,
	getServerOwner,
	listServerIdsForUser,
	recordServerOwner
} from './ownership.ts';

let adapter: Adapter | undefined;
let guarded: Adapter | undefined;
let adapterSettingsVersion = -1;

export const resetAdapter = () => {
	adapter = undefined;
	guarded = undefined;
	adapterSettingsVersion = -1;
};

/** The demo mock adapter is allowed everywhere except production, unless explicitly opted in. */
export const mockAdapterAllowed = () =>
	!(
		process.env.NODE_ENV === 'production' &&
		process.env.NEOACTYL_ALLOW_MOCK !== '1'
	);

/**
 * Why the configured panel adapter cannot be used, or null when it can.
 * This is a configuration error an administrator must fix — callers that can
 * degrade gracefully (login auto-linking, the dashboard) should check this
 * instead of letting getAdapter() throw mid-request.
 */
export const panelAdapterConfigError = (): AdapterError | null => {
	const { adapter: kind, url, token } = getPanelConfig();
	const problem = describePanelAdapterConfigProblem({
		adapterId: kind,
		url,
		token,
		mockAllowed: mockAdapterAllowed()
	});

	return problem ? new AdapterError(problem, 'VALIDATION', 503) : null;
};

const rawAdapter = (): Adapter => {
	const version = getSettingsVersion();

	if (!adapter || adapterSettingsVersion !== version) {
		// Fail closed with an actionable message. Never silently substitute
		// the mock adapter: in production that turned a missing/incorrect
		// configuration into a generic 500 on every login.
		const configError = panelAdapterConfigError();
		if (configError) throw configError;

		const { adapter: kind, url, token, clientToken } = getPanelConfig();
		const definition = findPanelAdapter(kind) ?? findPanelAdapter(DEFAULT_PANEL_ADAPTER)!;

		adapter = assertAdapterContract(
			createPanelAdapter(definition.id, { url, token, clientToken })
		);
		adapterSettingsVersion = version;
	}

	return adapter;
};

const severityFor = (cause: AdapterError) =>
	cause.code === 'UNAUTHORIZED' || cause.code === 'NOT_FOUND' || cause.code === 'VALIDATION'
		? 'warning'
		: 'error';

const normalizeFailure = (method: string, cause: unknown): AdapterError => {
	const normalized =
		cause instanceof AdapterError
			? cause
			: new AdapterError(
					'The panel request failed. Please try again.',
					'UNKNOWN',
					502,
					cause
				);

	logActivity({
		action: 'adapter.failure',
		severity: severityFor(normalized),
		message: `Panel adapter ${method} failed: ${cause instanceof Error ? cause.message : String(cause)}`,
		metadata: {
			method,
			code: normalized.code,
			statusCode: normalized.statusCode,
			causeStack: cause instanceof Error ? cause.stack : undefined
		}
	});

	return normalized;
};

const guardedAdapters = new WeakMap<Adapter, Adapter>();

const guardAdapter = (base: Adapter): Adapter => {
	const cached = guardedAdapters.get(base);
	if (cached) return cached;

	const wrapped = new Proxy(base, {
		get(target, property, receiver) {
			const value = Reflect.get(target, property, receiver);

			if (typeof value !== 'function' || typeof property !== 'string') return value;

			return function guardedMethod(this: unknown, ...args: unknown[]) {
				try {
					const result = value.apply(target, args);

					if (result && typeof (result as Promise<unknown>).then === 'function') {
						return (result as Promise<unknown>).catch((cause) => {
							throw normalizeFailure(property, cause);
						});
					}

					return result;
				} catch (cause) {
					throw normalizeFailure(property, cause);
				}
			};
		}
	}) as Adapter;

	guardedAdapters.set(base, wrapped);
	return wrapped;
};

let guardedFor: Adapter | undefined;

export const getAdapter = (): Adapter => {
	const base = rawAdapter();

	if (!guarded || guardedFor !== base) {
		guarded = guardAdapter(base);
		guardedFor = base;
	}

	return guarded;
};

const SERVER_METHODS = new Set<keyof Adapter>([
	'getServer',
	'updateServer',
	'deleteServer',
	'suspendServer',
	'unsuspendServer',
	'startServer',
	'stopServer',
	'restartServer',
	'killServer',
	'reinstallServer',
	'sendCommand',
	'getConsole',
	'getResources',
	'getResourcesHistory',
	'getWebsocket',
	'listAllocations',
	'createAllocation',
	'deleteAllocation',
	'setPrimaryAllocation',
	'listBackups',
	'createBackup',
	'abortBackup',
	'deleteBackup',
	'restoreBackup',
	'getBackupDownloadUrl',
	'getFileDownloadUrl',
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
	'renameFile',
	'copyFile',
	'compressFiles',
	'decompressFile',
	'uploadFiles',
	'downloadToServer'
]);

const ownership = new Map<string, { owner: string | null; expires: number }>();

type ScopedHooks = {
	list: () => Promise<Server[]>;
	create: (input: CreateServer) => Promise<Server>;
	ensureOwned: (serverId: string) => Promise<void>;
	remove: (serverId: string) => Promise<void>;
};

const METHOD_CAPABILITY: Partial<Record<keyof Adapter, string>> = {
	startServer: 'servers.power',
	stopServer: 'servers.power',
	restartServer: 'servers.power',
	killServer: 'servers.power',
	reinstallServer: 'servers.power',
	updateServer: 'servers.update',
	deleteServer: 'servers.delete',
	suspendServer: 'servers.suspend',
	unsuspendServer: 'servers.suspend',
	sendCommand: 'console.commands',
	getConsole: 'console.history',
	getWebsocket: 'console.websocket',
	getFileSystem: 'files.read',
	listFiles: 'files.read',
	readFile: 'files.read',
	getFileDownloadUrl: 'files.read',
	writeFile: 'files.write',
	createFile: 'files.write',
	uploadFiles: 'files.upload',
	downloadToServer: 'files.upload',
	createDirectory: 'files.manage',
	deleteFiles: 'files.manage',
	renameFile: 'files.manage',
	copyFile: 'files.manage',
	compressFiles: 'files.manage',
	decompressFile: 'files.manage',
	listAllocations: 'allocations',
	createAllocation: 'allocations',
	deleteAllocation: 'allocations',
	setPrimaryAllocation: 'allocations',
	listBackups: 'backups',
	createBackup: 'backups',
	deleteBackup: 'backups',
	restoreBackup: 'backups',
	getBackupDownloadUrl: 'backups',
	listDatabases: 'databases',
	createDatabase: 'databases',
	deleteDatabase: 'databases',
	listSchedules: 'schedules',
	createSchedule: 'schedules',
	updateSchedule: 'schedules',
	deleteSchedule: 'schedules',
	getStartup: 'startup',
	updateStartup: 'startup',
	listSubusers: 'subusers',
	createSubuser: 'subusers',
	updateSubuser: 'subusers',
	deleteSubuser: 'subusers',
	listActivities: 'activities',
	getResources: 'resources',
	getResourcesHistory: 'resources',
	abortBackup: 'backups',
	rotateDatabasePassword: 'databases',
	chmodFiles: 'files.manage'
};

const capabilityAllows = (target: Adapter, path: string | undefined): boolean => {
	if (!path) return true;

	let current: unknown = target.capabilities;
	for (const part of path.split('.')) {
		if (!current || typeof current !== 'object') return false;
		current = (current as Record<string, unknown>)[part];
	}

	return current === true;
};

const FILE_PATH_ARGS: Partial<Record<keyof Adapter, number[]>> = {
	getFileDownloadUrl: [0],
	listFiles: [0],
	readFile: [0],
	writeFile: [0],
	createFile: [0],
	createDirectory: [0],
	chmodFiles: [0],
	deleteFiles: [0],
	renameFile: [0, 1],
	copyFile: [0, 1],
	compressFiles: [0],
	decompressFile: [0],
	uploadFiles: [0],
	downloadToServer: [0]
};

const FILE_NAME_ARGS: Partial<Record<keyof Adapter, number[]>> = {
	createFile: [1],
	createDirectory: [1],
	compressFiles: [1],
	downloadToServer: [1]
};

const confinePath = (value: unknown): unknown => {
	if (Array.isArray(value)) return value.map(confinePath);
	if (typeof value !== 'string') return value;

	const normalized = value.replace(/\\/g, '/');
	const withoutRoot = normalized.startsWith('/home/container')
		? normalized.slice('/home/container'.length)
		: normalized;
	const segments = withoutRoot.split('/');

	if (segments.includes('..')) {
		throw new AdapterError('Invalid file path.', 'VALIDATION', 400);
	}

	return segments.filter((segment) => segment && segment !== '.').join('/');
};

const confineName = (value: unknown): unknown => {
	if (typeof value !== 'string') return value;

	if (
		!value ||
		value === '.' ||
		value === '..' ||
		value.includes('/') ||
		value.includes('\\')
	) {
		throw new AdapterError('Invalid file name.', 'VALIDATION', 400);
	}

	return value;
};

/**
 * Restrict every server-scoped adapter method to servers the current user can
 * access. The ownership lookup itself is provided by the caller so panel-account
 * adapters and database-backed adapters can share the same enforcement.
 */
const scopedAdapter = (target: Adapter, hooks: ScopedHooks): Adapter => {
	return new Proxy(target, {
		get(base, property, receiver) {
			const value = Reflect.get(base, property, receiver);

			if (property === 'getServers') {
				return () => hooks.list();
			}

			if (property === 'createServer') {
				return (input: CreateServer) => hooks.create(input);
			}

			if (property === 'deleteServer') {
				return async (serverId: string) => {
					if (!capabilityAllows(base, METHOD_CAPABILITY.deleteServer)) {
						throw new AdapterError('Deleting servers is not supported by this panel.', 'UNSUPPORTED', 400);
					}
					await hooks.ensureOwned(serverId);
					await base.deleteServer(serverId);
					await hooks.remove(serverId);
				};
			}

			if (property === 'getPanelBlueprint') {
				return async (scope: PanelScope, serverId?: string) => {
					if (serverId) await hooks.ensureOwned(serverId);
					else if (scope === 'server') {
						throw new AdapterError('A server is required for this panel action.', 'VALIDATION', 400);
					}
					return base.getPanelBlueprint(scope, serverId);
				};
			}

			if (property === 'getPanelPrompts') {
				return async (scope: PanelScope, serverId?: string, context?: { output?: string }) => {
					if (serverId) await hooks.ensureOwned(serverId);
					else if (scope === 'server') {
						throw new AdapterError('A server is required for this panel action.', 'VALIDATION', 400);
					}
					return base.getPanelPrompts(scope, serverId, context);
				};
			}

			if (property === 'runPanelAction') {
				return async (request: PanelActionRequest) => {
					if (request.serverId) {
						await hooks.ensureOwned(request.serverId);
					} else if (request.scope === 'server') {
						throw new AdapterError('A server is required for this panel action.', 'VALIDATION', 400);
					}

					return base.runPanelAction(request);
				};
			}

			if (
				typeof property === 'string' &&
				SERVER_METHODS.has(property as keyof Adapter) &&
				typeof value === 'function'
			) {
				return async (serverId: string, ...args: unknown[]) => {
					await hooks.ensureOwned(serverId);

					if (!capabilityAllows(base, METHOD_CAPABILITY[property as keyof Adapter])) {
						throw new AdapterError('This operation is not supported by the connected panel.', 'UNSUPPORTED', 400);
					}

					const pathIndexes = FILE_PATH_ARGS[property as keyof Adapter] ?? [];
					for (const index of pathIndexes) {
						if (index < args.length) args[index] = confinePath(args[index]);
					}
					for (const index of FILE_NAME_ARGS[property as keyof Adapter] ?? []) {
						if (index < args.length) args[index] = confineName(args[index]);
					}

					if (property === 'updateStartup') {
						const input = args[0] as { variables?: Array<{ key: string }> } | undefined;
						if (input?.variables) {
							const startup = await base.getStartup(serverId);
							const editable = new Set(
								startup.variables.filter((v) => v.editable).map((v) => v.key)
							);
							for (const variable of input.variables) {
								if (!editable.has(variable.key)) {
									throw new AdapterError(
										`Startup variable "${variable.key}" is not editable.`,
										'VALIDATION',
										400
									);
								}
							}
						}
					}

					if (property === 'createAllocation' || property === 'createDatabase') {
						const server = await base.getServer(serverId);
						if (property === 'createAllocation' && server.allocationLimit) {
							const existing = await base.listAllocations(serverId);
							if (existing.length >= server.allocationLimit) {
								throw new AdapterError('This server has reached its allocation limit.', 'VALIDATION', 400);
							}
						}
						if (property === 'createDatabase' && server.databaseLimit) {
							const existing = await base.listDatabases(serverId);
							if (existing.length >= server.databaseLimit) {
								throw new AdapterError('This server has reached its database limit.', 'VALIDATION', 400);
							}
						}
					}

					return value.apply(base, [serverId, ...args]);
				};
			}

			return typeof value === 'function' ? value.bind(base) : value;
		}
	}) as Adapter;
};

const ownedAdapter = (target: Adapter, panelUserId: string): Adapter => {
	const ensureOwned = async (serverId: string) => {
		const cached = ownership.get(serverId);
		let owner: string | null;

		if (cached && cached.expires > Date.now()) {
			owner = cached.owner;
		} else {
			owner = await target.getServerOwner(serverId);
			if (owner !== null) {
				if (ownership.size > 1000) ownership.clear();
				ownership.set(serverId, { owner, expires: Date.now() + 15_000 });
			}
		}

		if (owner !== panelUserId) {
			throw new AdapterError('Server not found', 'NOT_FOUND', 404);
		}
	};

	return scopedAdapter(target, {
		list: () => target.getServers(panelUserId),
		create: async (input) => {
			const server = await target.createServer({ ...input, ownerId: panelUserId });
			ownership.set(server.id, { owner: panelUserId, expires: Date.now() + 15_000 });
			return server;
		},
		ensureOwned,
		remove: async (serverId) => {
			ownership.delete(serverId);
		}
	});
};

/**
 * Ownership for adapters without panel account linking. The panel itself has
 * no concept of the Neoactyl user, so server ids are mapped to Neoactyl user ids
 * in `server_ownership`.
 */
const dbOwnedAdapter = (target: Adapter, userId: string): Adapter => {
	const ensureOwned = async (serverId: string) => {
		const owner = await getServerOwner(serverId);

		if (owner !== userId) {
			throw new AdapterError('Server not found', 'NOT_FOUND', 404);
		}
	};

	return scopedAdapter(target, {
		list: async () => {
			const ids = new Set(await listServerIdsForUser(userId));
			if (ids.size === 0) return [];

			const servers = await target.getServers();
			return servers.filter((server) => ids.has(server.id));
		},
		create: async (input) => {
			const server = await target.createServer(input);
			try {
				await recordServerOwner(server.id, userId);
			} catch (cause) {
				try {
					await target.deleteServer(server.id);
				} catch {
				}
				throw cause;
			}
			return server;
		},
		ensureOwned,
		remove: async (serverId) => {
			await deleteServerOwner(serverId);
		}
	});
};

const getAdapterForPanelUser = (panelUserId: string): Adapter => {
	const base = rawAdapter();

	return base.capabilities.accounts.link
		? guardAdapter(ownedAdapter(base, panelUserId))
		: guardAdapter(base);
};

// Server methods that must keep working while a server is suspended: reading
// it so the UI can show the suspension, and deleting it entirely.
const BILLING_UNRESTRICTED_METHODS = new Set<keyof Adapter>(['getServer', 'deleteServer']);

const billingGuardedAdapters = new WeakMap<Adapter, Adapter>();

/**
 * Lock a server down once billing has suspended it or its renewal date passed.
 *
 * A panel-side suspend alone is not enough: an expired server must not be
 * startable through the console or the adapter API either. Only renewal (a
 * direct billing operation), deletion, and loading the server itself remain
 * available until the server is renewed.
 */
const billingGuardAdapter = (base: Adapter): Adapter => {
	const cached = billingGuardedAdapters.get(base);
	if (cached) return cached;

	const wrapped = new Proxy(base, {
		get(target, property, receiver) {
			const value = Reflect.get(target, property, receiver);

			if (typeof value !== 'function' || typeof property !== 'string') return value;

			if (
				!SERVER_METHODS.has(property as keyof Adapter) ||
				BILLING_UNRESTRICTED_METHODS.has(property as keyof Adapter)
			) {
				return function passThrough(this: unknown, ...args: unknown[]) {
					return value.apply(target, args);
				};
			}

			return async function guardedServerMethod(this: unknown, serverId: string, ...args: unknown[]) {
				const access = await getServerBillingAccess(serverId);

				if (access.restricted) {
					throw new AdapterError(
						access.reason === 'deleted'
							? 'This server has been deleted.'
							: 'This server is suspended. Renew it to restore access.',
						'UNAUTHORIZED',
						403
					);
				}

				return value.apply(target, [serverId, ...args]);
			};
		}
	}) as Adapter;

	billingGuardedAdapters.set(base, wrapped);
	return wrapped;
};

export const canUseUserAdapter = (userId?: string, panelUserId?: string | null): boolean => {
	const base = getAdapter();

	if (!base.capabilities.accounts.link) {
		if (getPanelConfig().adapter === 'mock') return true;
		return Boolean(userId);
	}

	return Boolean(panelUserId);
};

export const getUserAdapter = (userId?: string, panelUserId?: string | null): Adapter => {
	const base = getAdapter();

	// Adapters with panel accounts must always scope server access to the
	// linked panel user. The `panel.linkAccounts` setting only controls
	// automatic linking during login; it must never make every user share the
	// admin token and therefore control each other's servers.
	if (!base.capabilities.accounts.link) {
		// The mock adapter is a single-user demo with pre-seeded sample servers.
		// Requiring ownership rows would hide those sample servers, so keep the
		// demo behaviour there.
		if (getPanelConfig().adapter === 'mock') return billingGuardAdapter(base);

		if (!userId) {
			error(403, {
				message: 'You need to be signed in to access servers.'
			});
		}

		return billingGuardAdapter(dbOwnedAdapter(base, userId));
	}

	if (!panelUserId) {
		error(403, {
			message: 'Your account is not linked to a panel account.'
		});
	}

	return billingGuardAdapter(getAdapterForPanelUser(panelUserId));
};
