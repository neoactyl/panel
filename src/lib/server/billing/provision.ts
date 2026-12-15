import type { CreateServer, Server } from '#lib/adapter/sdk.ts';
import type { Adapter } from '#lib/server/panel/base.ts';
import { createServerBilling } from '#lib/server/billing/billing.ts';
import { addCredits, spendCredits } from '#lib/server/billing/credits.ts';
import type { CreditTransactionKind } from '#lib/server/db/operational-schema.ts';
import { assertWithinQuota, quotaIsEnforced, withUserQuotaLock } from '#lib/server/quota/resources.ts';
import { addUserQuota, getEffectiveQuota } from '#lib/server/quota/user.ts';
import { logActivity } from '#lib/server/system/logs.ts';

export const refundProvisionCharge = async (
	userId: string,
	amount: number,
	reference: string,
	description: string,
) => {
	if (amount <= 0) return;

	try {
		await addCredits({
			userId,
			amount,
			kind: 'refund',
			reference: `refund:${reference}`,
			description,
		});
	} catch (cause) {
		console.error('Unable to refund provision charge.', cause);
		logActivity({
			userId,
			action: 'provision.refund_failed',
			severity: 'error',
			message: `Provision refund of ${amount} credits failed and needs a retry.`,
			metadata: { reference, amount },
		});
	}
};

export type ProvisionBillingParams = {
	storefrontItemId: string | null;
	baseRenewalPrice: number;
	renewalPrice: number;
	intervalDays: number;
	autoRenew: boolean;
};

export type ProvisionServerParams = {
	adapter: Adapter;
	userId: string;
	server: CreateServer;
	cost: number;
	chargeKind: CreditTransactionKind;
	reference: string;
	chargeDescription: string;
	chargeMetadata?: Record<string, unknown>;
	quotaGrant?: { cpu: number; memory: number; disk: number } | null;
	billing: ProvisionBillingParams | null;
	refundDescription: string;
};

export type ProvisionServerResult =
	| { ok: true; server: Server }
	| { ok: false; stage: 'charge' | 'create' | 'billing'; cause: unknown };

export const provisionServer = async (
	params: ProvisionServerParams,
): Promise<ProvisionServerResult> => {
	const { adapter, userId, server, cost, reference } = params;
	let charged = 0;
	let quotaGranted = false;

	const revertQuotaGrant = async () => {
		if (!quotaGranted || !params.quotaGrant) return;
		quotaGranted = false;

		try {
			await addUserQuota(userId, {
				cpu: -params.quotaGrant.cpu,
				memory: -params.quotaGrant.memory,
				disk: -params.quotaGrant.disk,
			});
		} catch (cause) {
			console.error('Unable to revert quota grant.', cause);
		}
	};

	const compensate = async () => {
		await revertQuotaGrant();
		await refundProvisionCharge(userId, charged, reference, params.refundDescription);
	};

	if (cost > 0) {
		try {
			await spendCredits({
				userId,
				amount: cost,
				kind: params.chargeKind,
				reference,
				description: params.chargeDescription,
				metadata: params.chargeMetadata,
			});
			charged = cost;
		} catch (cause) {
			return { ok: false, stage: 'charge', cause };
		}
	}

	let created: Server;

	try {
		if (params.quotaGrant) {
			await addUserQuota(userId, params.quotaGrant);
			quotaGranted = true;
		}

		created = await withUserQuotaLock(userId, async () => {
			const freshQuota = quotaIsEnforced() ? await getEffectiveQuota(userId) : null;
			await assertWithinQuota(adapter, server, freshQuota ?? undefined);
			return adapter.createServer(server);
		});
	} catch (cause) {
		await compensate();
		return { ok: false, stage: 'create', cause };
	}

	if (params.billing) {
		try {
			await createServerBilling({
				serverId: created.id,
				userId,
				...params.billing,
			});
		} catch (cause) {
			console.error(
				'Unable to create billing for a provisioned server; deleting the server and refunding.',
				cause,
			);

			try {
				await adapter.deleteServer(created.id);
			} catch (deleteCause) {
				console.error('Unable to delete server after billing failure.', deleteCause);
			}

			await compensate();
			return { ok: false, stage: 'billing', cause };
		}
	}

	return { ok: true, server: created };
};
