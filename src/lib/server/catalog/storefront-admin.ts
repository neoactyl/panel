import { and, asc, eq } from 'drizzle-orm';
import { getAdapter } from '#lib/server/panel/guarded-adapter.ts';
import { db } from '#lib/server/db/index.ts';
import { storefrontItem, storefrontRedemption } from '#lib/server/db/operational-schema.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import type { StorefrontItemFields } from '#lib/schemas.ts';

const SUCCESS_MODES = ['console', 'redirect', 'message'] as const;
type SuccessMode = (typeof SUCCESS_MODES)[number];
export class StorefrontError extends Error {
	code: 'NOT_FOUND';

	constructor(message: string, code: StorefrontError['code'], cause?: unknown) {
		super(message, { cause });
		this.name = 'StorefrontError';
		this.code = code;
	}
}

export type StorefrontCatalog = {
	nodes: { id: string; name: string }[];
	groups: { id: number; name: string }[];
	software: { id: number; name: string; groupId: number }[];
};

export type StorefrontItemValues = {
	name: string;
	description: string;
	icon: string;
	kind: 'server' | 'resource';
	enabled: boolean;
	oncePerUser: boolean;
	price: number;
	renewalPrice: number;
	durationDays: number;
	renewable: boolean;
	stackable: boolean;
	removable: boolean;
	cpu: number;
	memory: number;
	disk: number;
	node: string;
	softwareGroup: number | null;
	software: number | null;
	successMode: SuccessMode;
	successUrl: string;
	successMessage: string;
	sortOrder: number;
};

const parseOptionalId = (raw: string): number | null | undefined => {
	if (!raw) return null;
	const parsed = Number(raw);
	return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
};

export type StorefrontItemFormResult = { values: StorefrontItemValues } | { error: string };

export const storefrontItemValuesFromForm = (
	data: StorefrontItemFields
): StorefrontItemFormResult => {
	const kind = data.kind;

	if (kind === 'server' && (data.cpu ?? 0) < 1) {
		return { error: 'CPU, memory, and disk must be at least 1 for full servers.' };
	}

	const total = (data.cpu ?? 0) + (data.memory ?? 0) + (data.disk ?? 0);
	if (kind === 'resource' && total <= 0) {
		return { error: 'Resource upgrades need at least one non-zero resource.' };
	}

	const softwareGroup = kind === 'server' ? parseOptionalId(data.softwareGroup) : null;
	const software = kind === 'server' ? parseOptionalId(data.software) : null;

	if (softwareGroup === undefined || software === undefined) {
		return { error: 'Software selections must be valid catalog IDs.' };
	}

	return {
		values: {
			name: data.name,
			description: data.description,
			icon: data.icon,
			kind,
			enabled: data.enabled,
			oncePerUser: data.oncePerUser,
			price: data.price,
			renewalPrice: kind === 'server' ? data.renewalPrice : 0,
			durationDays: data.durationDays,
			renewable: kind === 'server' ? data.renewable : false,
			stackable: data.stackable,
			removable: kind === 'server' ? data.removable : false,
			cpu: data.cpu ?? 0,
			memory: data.memory ?? 0,
			disk: data.disk ?? 0,
			node: kind === 'server' ? data.node : '',
			softwareGroup,
			software,
			successMode: data.successMode,
			successUrl: data.successUrl,
			successMessage: data.successMessage,
			sortOrder: data.sortOrder
		}
	};
};

export const loadStorefrontCatalog = async (): Promise<{
	catalog: StorefrontCatalog;
	catalogError: string;
}> => {
	try {
		const adapter = getAdapter();
		const [nodes, groups, software] = await Promise.all([
			adapter.getNodes(),
			adapter.listSoftwareGroups(),
			adapter.listSoftwares()
		]);

		return {
			catalog: {
				nodes: nodes.map((node) => ({ id: node.id, name: node.name })),
				groups: groups.map((group) => ({ id: group.id, name: group.name })),
				software: software.map((egg) => ({ id: egg.id, name: egg.name, groupId: egg.groupId }))
			},
			catalogError: ''
		};
	} catch (cause) {
		return {
			catalog: { nodes: [], groups: [], software: [] },
			catalogError:
				cause instanceof Error
					? cause.message
					: 'Unable to load the panel catalog for the storefront editor.'
		};
	}
};

export const getStorefrontItem = async (id: string) =>
	db.select().from(storefrontItem).where(eq(storefrontItem.id, id)).get();

export const listStorefrontItems = async () =>
	db
		.select()
		.from(storefrontItem)
		.orderBy(asc(storefrontItem.sortOrder), asc(storefrontItem.createdAt));

export const saveStorefrontItem = async (
	id: string | null,
	values: StorefrontItemValues,
	adminId?: string
) => {
	if (id) {
		const existing = await getStorefrontItem(id);
		if (!existing) throw new StorefrontError('Storefront item not found.', 'NOT_FOUND');

		await db
			.update(storefrontItem)
			.set({ ...values, updatedAt: new Date() })
			.where(eq(storefrontItem.id, id))
			.run();
	} else {
		await db.insert(storefrontItem).values(values).run();
	}

	logActivity({
		userId: adminId,
		action: id ? 'admin.storefront.update' : 'admin.storefront.create',
		message: `${id ? 'Updated' : 'Created'} storefront item "${values.name}"`,
		metadata: {
			itemId: id,
			kind: values.kind,
			price: values.price,
			cpu: values.cpu,
			memory: values.memory,
			disk: values.disk
		}
	});

	return true;
};

export const deleteStorefrontItem = async (id: string, adminId?: string) => {
	const existing = await getStorefrontItem(id);
	if (!existing) return false;

	await db.delete(storefrontItem).where(eq(storefrontItem.id, id)).run();

	logActivity({
		userId: adminId,
		action: 'admin.storefront.delete',
		message: `Deleted storefront item "${existing.name}"`,
		metadata: { itemId: id }
	});

	return true;
};

export const getEnabledStorefrontItem = async (itemId: string) =>
	db
		.select()
		.from(storefrontItem)
		.where(and(eq(storefrontItem.id, itemId), eq(storefrontItem.enabled, true)))
		.get();

export const claimRedemption = async (userId: string, itemId: string, claimKey: string | null) => {
	const rows = await db
		.insert(storefrontRedemption)
		.values({
			itemId,
			userId,
			serverId: null,
			status: 'pending',
			message: '',
			claimKey
		})
		.onConflictDoNothing()
		.returning({ id: storefrontRedemption.id });

	return rows[0]?.id ?? null;
};

export const releaseRedemption = async (id: string) => {
	await db.delete(storefrontRedemption).where(eq(storefrontRedemption.id, id)).run();
};

export const completeRedemption = async (id: string, serverId: string | null, message: string) => {
	await db
		.update(storefrontRedemption)
		.set({ status: 'completed', serverId, message })
		.where(eq(storefrontRedemption.id, id))
		.run();
};
