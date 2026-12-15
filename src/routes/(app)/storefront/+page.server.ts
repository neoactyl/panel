import { requireUser } from '#lib/server/auth/admin.ts';
import { actionFailure } from '#lib/server/action-error.ts';
import { fail, isRedirect, redirect } from '@sveltejs/kit';
import { and, asc, desc, eq } from 'drizzle-orm';
import { AdapterError, type CreateServer, type Server } from '#lib/adapter/sdk.ts';
import {
	quotaIsEnforced,
	remainingResources,
	resourceTotals,
} from '#lib/server/quota/resources.ts';
import { canUseUserAdapter, getUserAdapter } from '#lib/server/panel/guarded-adapter.ts';
import { getRenewalSettings } from '#lib/server/billing/billing.ts';
import { provisionServer, refundProvisionCharge } from '#lib/server/billing/provision.ts';
import { CreditError, spendCredits } from '#lib/server/billing/credits.ts';
import { db } from '#lib/server/db/index.ts';
import { storefrontItem, storefrontRedemption } from '#lib/server/db/operational-schema.ts';
import {
	claimRedemption,
	completeRedemption,
	getEnabledStorefrontItem,
	releaseRedemption
} from '#lib/server/catalog/storefront-admin.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import { effectiveSoftwarePolicy, getSoftwarePolicies } from '#lib/server/catalog/software-policy.ts';
import { addUserQuota, getEffectiveQuota } from '#lib/server/quota/user.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const items = await db
		.select()
		.from(storefrontItem)
		.where(eq(storefrontItem.enabled, true))
		.orderBy(asc(storefrontItem.sortOrder), asc(storefrontItem.createdAt));

	const redemptions = await db
		.select({
			itemId: storefrontRedemption.itemId,
			serverId: storefrontRedemption.serverId,
			status: storefrontRedemption.status,
			createdAt: storefrontRedemption.createdAt,
		})
		.from(storefrontRedemption)
		.where(eq(storefrontRedemption.userId, requireUser(locals).id))
		.orderBy(desc(storefrontRedemption.createdAt))
		.limit(200);

	const available = canUseUserAdapter(locals.user?.id, locals.panelUserId);
	const adapter = available ? getUserAdapter(locals.user?.id, locals.panelUserId) : null;
	const quotaEnforced = Boolean(adapter && locals.user?.id && quotaIsEnforced());
	const effectiveQuota = quotaEnforced ? await getEffectiveQuota(locals.user?.id) : null;
	const renewal = getRenewalSettings();

	let servers: Server[] = [];

	if (adapter && (quotaEnforced || items.length > 0)) {
		try {
			servers = await adapter.getServers();
		} catch (cause) {
			console.error('Unable to load servers for the storefront.', cause);
		}
	}

	return {
		items: items.map((item) => ({
			...item,
			claimed:
				(item.oncePerUser || (item.kind === 'resource' && !item.stackable)) &&
				redemptions.some((entry) => entry.itemId === item.id),
		})),
		redemptions,
		available,
		canCreate: Boolean(adapter?.capabilities.servers.create),
		remaining: effectiveQuota ? remainingResources(servers, effectiveQuota) : null,
		used: effectiveQuota ? resourceTotals(servers) : null,
		quota: effectiveQuota,
		servers,
		renewal,
	};
};

export const actions: Actions = {
	claim: async ({ locals, request }) => {
		if (!locals.user) return fail(401, { error: 'You must sign in to claim an item.' });

		const data = await request.formData();
		const itemId = String(data.get('itemId') ?? '').trim();
		if (!itemId) return fail(400, { error: 'Choose a storefront item.' });

		const item = await getEnabledStorefrontItem(itemId);

		if (!item) return fail(404, { error: 'This storefront item is unavailable.' });

		const onceLimited = item.oncePerUser || (item.kind === 'resource' && !item.stackable);
		const claimKey = onceLimited ? `${item.id}:${locals.user.id}` : null;

		const adapter = getUserAdapter(locals.user?.id, locals.panelUserId);
		const renewal = getRenewalSettings();
		const price = renewal.enabled ? Math.max(0, item.price) : 0;

		if (item.kind === 'resource') {
			const reference = `storefront:${item.id}:${crypto.randomUUID()}`;
			const claimId = await claimRedemption(locals.user.id, item.id, claimKey);
			if (!claimId) return fail(400, { error: 'You have already claimed this item.' });

			let charged = 0;

			if (price > 0) {
				try {
					await spendCredits({
						userId: locals.user.id,
						amount: price,
						kind: 'storefront_purchase',
						reference,
						description: `Purchased ${item.name} as extra resource quota`,
						metadata: { itemId: item.id },
					});
					charged = price;
				} catch (cause) {
					await releaseRedemption(claimId);
					if (cause instanceof CreditError) return actionFailure(cause, undefined, { status: 402 });
					throw cause;
				}
			}

			try {
				await addUserQuota(locals.user.id, {
					cpu: Math.max(0, item.cpu),
					memory: Math.max(0, item.memory),
					disk: Math.max(0, item.disk),
				});
			} catch (cause) {
				await releaseRedemption(claimId);
				await refundProvisionCharge(
					locals.user.id,
					charged,
					reference,
					'Refund for a failed resource upgrade',
				);
				throw cause;
			}

			await completeRedemption(claimId, null, item.successMessage);

			logActivity({
				userId: locals.user.id,
				action: 'storefront.purchase',
				message: `Purchased ${item.name} as extra resource quota`,
				metadata: {
					itemId: item.id,
					cpu: item.cpu,
					memory: item.memory,
					disk: item.disk,
				},
			});

			return {
				success:
					item.successMessage || `${item.name} was added to your resource quota. Allocate it from the server settings.`,
			};
		}

		if (!adapter.capabilities.servers.create) {
			return fail(403, {
				error: 'Server creation is not supported by this panel.',
			});
		}

		const reference = `storefront:${item.id}:${crypto.randomUUID()}`;
		const quotaGrant = {
			cpu: Math.max(0, item.cpu),
			memory: Math.max(0, item.memory),
			disk: Math.max(0, item.disk),
		};
		let claimId: string | null = null;
		let provisionSucceeded = false;
		let provisionFailed = false;

		try {
			const [nodes, groups, softwares, servers] = await Promise.all([
				adapter.getNodes(),
				adapter.listSoftwareGroups(),
				adapter.listSoftwares(),
				adapter.getServers(),
			]);

			const node = item.node
				? nodes.find((entry) => entry.id === item.node || entry.name === item.node)
				: (nodes.find((entry) => entry.available) ?? nodes[0]);
			const software = item.software === null ? softwares[0] : softwares.find((entry) => entry.id === item.software);
			const softwareGroup = item.softwareGroup ?? groups.find((entry) => entry.id === software?.groupId)?.id;

			if (!node)
				return fail(400, {
					error: 'No panel node is available for this item.',
				});
			if (!software || softwareGroup === undefined) {
				return fail(400, { error: 'No software is available for this item.' });
			}

			const policies = await getSoftwarePolicies();
			const policy = effectiveSoftwarePolicy(policies.groups.get(softwareGroup), policies.software.get(software.id));
			const within = (value: number, minimum: number | null, maximum: number | null) =>
				(minimum === null || value >= minimum) && (maximum === null || value <= maximum);

			if (!policy.visible) {
				return fail(400, {
					error: 'This software is not available for deployment.',
				});
			}

			if (
				!within(item.cpu, policy.minCpu, policy.maxCpu) ||
				!within(item.memory, policy.minMemory, policy.maxMemory) ||
				!within(item.disk, policy.minDisk, policy.maxDisk)
			) {
				return fail(400, {
					error: 'This item does not fit the resource limits configured for its software.',
				});
			}

			const input: CreateServer = {
				name: item.name,
				description: item.description || undefined,
				node: node.id,
				software: software.id,
				softwareGroup,
				cpu: item.cpu,
				ram: item.memory,
				disk: item.disk,
				image: policy.dockerImage || undefined,
				startup: policy.startupCommand || undefined,
				variables: Object.keys(policy.environment).length > 0 ? { ...policy.environment } : undefined,
			};

			claimId = await claimRedemption(locals.user.id, item.id, claimKey);
			if (!claimId) return fail(400, { error: 'You have already claimed this item.' });

			const provisioned = await provisionServer({
				adapter,
				userId: locals.user.id,
				server: input,
				cost: price,
				chargeKind: 'storefront_purchase',
				reference,
				chargeDescription: `Purchased ${item.name}`,
				chargeMetadata: { itemId: item.id },
				quotaGrant,
				billing: renewal.enabled
					? {
							storefrontItemId: item.id,
							baseRenewalPrice: item.renewalPrice,
							renewalPrice: item.renewalPrice,
							intervalDays: item.durationDays,
							autoRenew: false,
						}
					: null,
				refundDescription: 'Refund for a failed storefront purchase',
			});

			if (!provisioned.ok) {
				provisionFailed = true;
				await releaseRedemption(claimId);
				claimId = null;

				if (provisioned.stage === 'charge' && provisioned.cause instanceof CreditError) {
					return actionFailure(provisioned.cause, undefined, { status: 402 });
				}

				if (provisioned.cause instanceof AdapterError) {
					return actionFailure(provisioned.cause);
				}

				throw provisioned.cause;
			}

			provisionSucceeded = true;
			const server = provisioned.server;

			await completeRedemption(claimId, server.id, item.successMessage);

			logActivity({
				userId: locals.user.id,
				action: 'storefront.claim',
				message: `Claimed storefront item "${item.name}"`,
				metadata: { itemId: item.id, serverId: server.id },
			});

			if (item.successMode === 'console') {
				redirect(303, `/server/${server.id}/console`);
			}

			if (item.successMode === 'redirect') {
				const target = (item.successUrl || '/server/{serverId}').replaceAll('{serverId}', server.id);
				redirect(303, target);
			}

			return {
				success: item.successMessage || `${item.name} is ready.`,
				serverId: server.id,
			};
		} catch (cause) {
			if (isRedirect(cause)) throw cause;

			// Provision failures are already compensated (quota reverted,
			// charge refunded) inside provisionServer; earlier failures
			// only need the redemption claim released.
			if (!provisionSucceeded && !provisionFailed && claimId) {
				await releaseRedemption(claimId);
			}

			if (cause instanceof AdapterError) {
				return actionFailure(cause);
			}

			throw cause;
		}
	},
};
