import { randomBytes } from 'node:crypto';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { addCreditsWith } from '#lib/server/billing/credits.ts';
import { db, withBusyRetry } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/auth.schema.ts';
import { activityLog, referral, referralProfile } from '#lib/server/db/operational-schema.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import { notifyUser } from '#lib/server/system/notifications.ts';
import { getBool, getNumber } from '#lib/server/config/settings.ts';
import { addUserQuota } from '#lib/server/quota/user.ts';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const makeCode = () => {
	const bytes = randomBytes(8);
	let code = '';
	for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
	return code;
};

export class ReferralError extends Error {
	code: 'GENERATION_FAILED';

	constructor(message: string, code: ReferralError['code'], cause?: unknown) {
		super(message, { cause });
		this.name = 'ReferralError';
		this.code = code;
	}
}

export const ensureReferralCode = async (userId: string): Promise<string> => {
	const existing = await db
		.select({ code: referralProfile.code })
		.from(referralProfile)
		.where(eq(referralProfile.userId, userId))
		.get();

	if (existing) return existing.code;

	for (let attempt = 0; attempt < 5; attempt += 1) {
		const code = makeCode();

		try {
			await db
				.insert(referralProfile)
				.values({ userId, code, createdAt: new Date() })
				.run();
			return code;
		} catch {
			const raced = await db
				.select({ code: referralProfile.code })
				.from(referralProfile)
				.where(eq(referralProfile.userId, userId))
				.get();
			if (raced) return raced.code;
		}
	}

	throw new ReferralError('Could not generate a referral code.', 'GENERATION_FAILED');
};

export const resolveReferralCode = async (code: string) => {
	const normalized = code.trim().toUpperCase();
	if (!normalized) return null;

	return (
		(await db
			.select({
				userId: referralProfile.userId,
				code: referralProfile.code,
				name: user.name
			})
			.from(referralProfile)
			.innerJoin(user, eq(user.id, referralProfile.userId))
			.where(eq(referralProfile.code, normalized))
			.get()) ?? null
	);
};

const registrationIp = async (userId: string): Promise<string | null> => {
	const row = await db
		.select({ ip: activityLog.ip })
		.from(activityLog)
		.where(and(eq(activityLog.action, 'auth.register'), eq(activityLog.userId, userId)))
		.orderBy(desc(activityLog.createdAt))
		.limit(1)
		.get();
	return row?.ip ?? null;
};

const isShareableIp = (ip: string | null): boolean =>
	Boolean(ip) &&
	ip !== 'unknown' &&
	ip !== '::1' &&
	ip !== '127.0.0.1' &&
	!ip!.startsWith('10.') &&
	!ip!.startsWith('192.168.') &&
	!/^172\.(1[6-9]|2\d|3[01])\./.test(ip!);

export const applyReferral = async (inviteeId: string, code: string) => {
	if (!getBool('invites.enabled')) return null;

	const profile = await resolveReferralCode(code);
	if (!profile) return null;
	if (profile.userId === inviteeId) return null;

	const existing = await db
		.select({ id: referral.id })
		.from(referral)
		.where(eq(referral.inviteeId, inviteeId))
		.get();

	if (existing) return null;

	const configuredRewards = {
		rewardCoins: Math.max(0, getNumber('invites.rewardCoins')),
		rewardCpu: Math.max(0, getNumber('invites.rewardCpu')),
		rewardMemory: Math.max(0, getNumber('invites.rewardMemory')),
		rewardDisk: Math.max(0, getNumber('invites.rewardDisk')),
		rewardServerSlots: Math.max(0, getNumber('invites.rewardServerSlots'))
	};

	let suppressionReason: 'same_ip' | 'velocity' | null = null;
	const [inviteeIp, inviterIp] = await Promise.all([
		registrationIp(inviteeId),
		registrationIp(profile.userId)
	]);
	if (isShareableIp(inviteeIp) && inviteeIp === inviterIp) {
		suppressionReason = 'same_ip';
	} else {
		const since = new Date(Date.now() - 24 * 3600_000);
		const recent = await db
			.select({ id: referral.id })
			.from(referral)
			.where(and(eq(referral.inviterId, profile.userId), gte(referral.createdAt, since)))
			.limit(21);
		if (recent.length >= 20) suppressionReason = 'velocity';
	}

	const rewards = suppressionReason
		? { rewardCoins: 0, rewardCpu: 0, rewardMemory: 0, rewardDisk: 0, rewardServerSlots: 0 }
		: configuredRewards;

	await withBusyRetry(() => db.transaction(async (tx) => {
		await tx
			.insert(referral)
			.values({
				inviterId: profile.userId,
				inviteeId,
				code: profile.code,
				...rewards,
				createdAt: new Date()
			})
			.run();

		if (rewards.rewardCoins > 0) {
			await addCreditsWith(tx, {
				userId: profile.userId,
				amount: rewards.rewardCoins,
				kind: 'referral',
				reference: `referral:${inviteeId}`,
				description: 'Referral reward',
				metadata: { inviteeId }
			});
		}

		if (rewards.rewardCpu || rewards.rewardMemory || rewards.rewardDisk || rewards.rewardServerSlots) {
			await addUserQuota(
				profile.userId,
				{
					cpu: rewards.rewardCpu,
					memory: rewards.rewardMemory,
					disk: rewards.rewardDisk,
					maxServers: rewards.rewardServerSlots
				},
				tx
			);
		}
	}));

	if (suppressionReason) {
		logActivity({
			userId: profile.userId,
			action: 'referral.suppressed',
			severity: 'warning',
			message: `Referral reward suppressed (${suppressionReason}).`,
			metadata: { inviteeId, code: profile.code, reason: suppressionReason }
		});
		return { inviterId: profile.userId, ...rewards, suppressed: suppressionReason };
	}

	logActivity({
		userId: profile.userId,
		action: 'referral.completed',
		severity: 'info',
		message: 'A referred user finished registration.',
		metadata: { inviteeId, code: profile.code, ...rewards }
	});

	await notifyUser({
		userId: profile.userId,
		kind: 'referral',
		title: 'Referral reward earned',
		body:
			rewards.rewardCoins > 0
				? `You earned ${rewards.rewardCoins} credits from a referral.`
				: 'Someone joined using your referral link.',
		url: '/invite'
	});

	return { inviterId: profile.userId, ...rewards };
};

export type ReferralStats = {
	enabled: boolean;
	code: string;
	total: number;
	rewardCoins: number;
	referrals: Array<{ id: string; name: string; email: string; createdAt: string }>;
};

export const getReferralStats = async (userId: string): Promise<ReferralStats> => {
	const enabled = getBool('invites.enabled');
	const code = await ensureReferralCode(userId);

	const [rows, countRow, totals] = await Promise.all([
		db
			.select({
				id: referral.id,
				name: user.name,
				email: user.email,
				createdAt: referral.createdAt
			})
			.from(referral)
			.innerJoin(user, eq(user.id, referral.inviteeId))
			.where(eq(referral.inviterId, userId))
			.orderBy(desc(referral.createdAt))
			.limit(200),
		db
			.select({ total: sql<number>`count(*)` })
			.from(referral)
			.where(eq(referral.inviterId, userId))
			.get(),
		db
			.select({
				rewardCoins: sql<number>`coalesce(sum(${referral.rewardCoins}), 0)`
			})
			.from(referral)
			.where(eq(referral.inviterId, userId))
			.get()
	]);

	return {
		enabled,
		code,
		total: countRow?.total ?? rows.length,
		rewardCoins: totals?.rewardCoins ?? 0,
		referrals: rows.map((row) => ({
			id: row.id,
			name: row.name,
			email: row.email,
			createdAt: row.createdAt.toISOString()
		}))
	};
};
