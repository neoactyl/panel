import { sql } from 'drizzle-orm';
import { actionFailure } from '#lib/server/action-error.ts';
import { adminFailure, requireAdmin } from '#lib/server/auth/admin.ts';
import { formBoolean, formNumber, formString } from '#lib/server/forms.ts';
import { db } from '#lib/server/db/index.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import { creditAccount, referral } from '#lib/server/db/operational-schema.ts';
import {
	createEarnTask,
	createVoucher,
	deleteEarnTask,
	deleteVoucher,
	listAllEarnTasks,
	listVouchers,
	updateEarnTask,
	updateVoucher
} from '#lib/server/rewards/earn.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	const [vouchers, tasks, creditTotal, referralTotal] = await Promise.all([
		listVouchers(),
		listAllEarnTasks(),
		db
			.select({ total: sql<number>`coalesce(sum(${creditAccount.balance}), 0)` })
			.from(creditAccount)
			.get(),
		db.select({ total: sql<number>`count(*)` }).from(referral).get()
	]);

	return {
		vouchers,
		tasks,
		stats: {
			credited: creditTotal?.total ?? 0,
			referrals: referralTotal?.total ?? 0
		}
	};
};

export const actions: Actions = {
	createVoucher: async ({ locals, request }) => {
		const denied = adminFailure(locals);
		if (denied) return denied;

		const data = await request.formData();

		try {
			const expires = formString(data, 'expiresAt');
			await createVoucher({
				code: formString(data, 'code'),
				description: formString(data, 'description'),
				kind: formString(data, 'kind') === 'resource' ? 'resource' : 'credits',
				credits: formNumber(data, 'credits'),
				cpu: formNumber(data, 'cpu'),
				memory: formNumber(data, 'memory'),
				disk: formNumber(data, 'disk'),
				maxUses: formNumber(data, 'maxUses'),
				expiresAt: expires || null,
				enabled: true
			});
			logActivity({ userId: locals.user?.id, action: 'admin.economy.voucher.create', message: 'Created a voucher.' });
			return { created: 'Voucher created.' };
		} catch (cause) {
			return actionFailure(cause);
		}
	},

	toggleVoucher: async ({ locals, request }) => {
		const denied = adminFailure(locals);
		if (denied) return denied;

		const data = await request.formData();
		try {
			await updateVoucher(formString(data, 'id'), {
				enabled: formBoolean(data, 'enabled')
			});
		} catch (cause) {
			return actionFailure(cause);
		}
		logActivity({ userId: locals.user?.id, action: 'admin.economy.voucher.toggle', message: 'Toggled a voucher.' });
		return { updated: true };
	},

	deleteVoucher: async ({ locals, request }) => {
		const denied = adminFailure(locals);
		if (denied) return denied;

		const data = await request.formData();
		try {
			await deleteVoucher(formString(data, 'id'));
		} catch (cause) {
			return actionFailure(cause);
		}
		logActivity({ userId: locals.user?.id, action: 'admin.economy.voucher.delete', message: 'Deleted a voucher.' });
		return { deleted: true };
	},

	createTask: async ({ locals, request }) => {
		const denied = adminFailure(locals);
		if (denied) return denied;

		const data = await request.formData();

		try {
			await createEarnTask({
				title: formString(data, 'title'),
				description: formString(data, 'description'),
				url: formString(data, 'url'),
				provider: formString(data, 'provider') || 'linkvertise',
				reward: formNumber(data, 'reward'),
				cooldownHours: formNumber(data, 'cooldownHours', 24),
				minSeconds: formNumber(data, 'minSeconds', 15),
				enabled: true,
				sortOrder: formNumber(data, 'sortOrder')
			});
			logActivity({ userId: locals.user?.id, action: 'admin.economy.task.create', message: 'Created an earn task.' });
			return { created: 'Task created.' };
		} catch (cause) {
			return actionFailure(cause);
		}
	},

	toggleTask: async ({ locals, request }) => {
		const denied = adminFailure(locals);
		if (denied) return denied;

		const data = await request.formData();
		try {
			await updateEarnTask(formString(data, 'id'), {
				enabled: formBoolean(data, 'enabled')
			});
		} catch (cause) {
			return actionFailure(cause);
		}
		logActivity({ userId: locals.user?.id, action: 'admin.economy.task.toggle', message: 'Toggled an earn task.' });
		return { updated: true };
	},

	deleteTask: async ({ locals, request }) => {
		const denied = adminFailure(locals);
		if (denied) return denied;

		const data = await request.formData();
		try {
			await deleteEarnTask(formString(data, 'id'));
		} catch (cause) {
			return actionFailure(cause);
		}
		logActivity({ userId: locals.user?.id, action: 'admin.economy.task.delete', message: 'Deleted an earn task.' });
		return { deleted: true };
	}
};



