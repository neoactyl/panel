import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { ensureOperationalSchema } from '#lib/server/db/bootstrap.ts';
import { activityLog, errorLog } from '#lib/server/db/operational-schema.ts';

export const LOG_RETENTION_DAYS = 30;
const LOG_RETENTION_MS = LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;

let lastPrunedAt = 0;
let pruning: Promise<void> | undefined;

export const logRetentionCutoff = (now = Date.now()) => new Date(now - LOG_RETENTION_MS);

export type ActivityInput = {
	userId?: string | null;
	action: string;
	message: string;
	severity?: 'info' | 'warning' | 'error';
	metadata?: unknown;
	ip?: string | null;
	path?: string | null;
};

export type ErrorInput = {
	reference: string;
	userId?: string | null;
	status: number;
	method?: string | null;
	path?: string | null;
	route?: string | null;
	message: string;
	stack?: string | null;
	metadata?: unknown;
};

type AggregatedError = ErrorInput & {
	fingerprint: string;
	count: number;
	lastSeen: Date;
};

const FLUSH_DELAY_MS = 250;
const FLUSH_MAX_DELAY_MS = 30_000;
const MAX_QUEUE = 500;

let activityQueue: ActivityInput[] = [];
const errorQueue = new Map<string, AggregatedError>();
let timer: ReturnType<typeof setTimeout> | undefined;
let flushPromise: Promise<void> | undefined;
let consecutiveFlushFailures = 0;

const safeMetadata = (metadata: unknown) => {
	if (metadata === undefined) return null;

	try {
		return JSON.stringify(metadata);
	} catch {
		return JSON.stringify({ note: 'Metadata could not be serialized.' });
	}
};

const fallbackActivity = (entry: ActivityInput) => {
	console.error(
		`[activity:${entry.severity ?? 'info'}] ${entry.action}: ${entry.message}`,
		entry.metadata ?? ''
	);
};

const fallbackError = (entry: AggregatedError) => {
	console.error(
		`[error:${entry.reference}] ${entry.message} (x${entry.count})`,
		entry.stack ?? '',
		entry.metadata ?? ''
	);
};

const fingerprintError = (entry: ErrorInput) => {
	const frame = entry.stack
		?.split('\n')
		.map((line) => line.trim())
		.find((line) => line.startsWith('at '));

	return createHash('sha256')
		.update([entry.status, entry.route ?? entry.path ?? '', entry.message, frame ?? ''].join('\n'))
		.digest('hex');
};

const schedule = () => {
	if (timer) return;
	const delay =
		consecutiveFlushFailures > 0
			? Math.min(FLUSH_DELAY_MS * 2 ** consecutiveFlushFailures, FLUSH_MAX_DELAY_MS)
			: FLUSH_DELAY_MS;
	timer = setTimeout(() => {
		timer = undefined;
		void flushLogs();
	}, delay);
	timer.unref?.();
};

const enqueue = <T>(queue: T[], entry: T) => {
	queue.push(entry);
	if (queue.length >= MAX_QUEUE) {
		if (timer) clearTimeout(timer);
		timer = undefined;
		void flushLogs();
	} else {
		schedule();
	}
};

export const logActivity = (entry: ActivityInput) => {
	enqueue(activityQueue, entry);
};

export const logError = (entry: ErrorInput) => {
	const fingerprint = fingerprintError(entry);
	const existing = errorQueue.get(fingerprint);
	const now = new Date();

	if (existing) {
		existing.count += 1;
		existing.lastSeen = now;
		existing.reference = entry.reference;
		existing.userId = entry.userId ?? existing.userId;
		existing.method = entry.method ?? existing.method;
		existing.path = entry.path ?? existing.path;
		existing.metadata = entry.metadata ?? existing.metadata;
	} else {
		errorQueue.set(fingerprint, {
			...entry,
			fingerprint,
			count: 1,
			lastSeen: now
		});
	}

	schedule();
};

const MAX_REQUEUE = MAX_QUEUE * 4;

export const flushLogs = async (): Promise<void> => {
	if (flushPromise) return flushPromise;

	flushPromise = doFlushLogs().finally(() => {
		flushPromise = undefined;
	});

	return flushPromise;
};

const doFlushLogs = async () => {
	const activities = activityQueue.splice(0, activityQueue.length);
	const errors = [...errorQueue.values()];
	errorQueue.clear();

	try {
		await ensureOperationalSchema();

		if (activities.length > 0) {
			await db
				.insert(activityLog)
				.values(
					activities.map((entry) => ({
						userId: entry.userId ?? null,
						action: entry.action,
						severity: entry.severity ?? 'info',
						message: entry.message,
						metadata: safeMetadata(entry.metadata),
						ip: entry.ip ?? null,
						path: entry.path ?? null
					}))
				)
				.run();
		}

		if (errors.length > 0) {
			await db
				.insert(errorLog)
				.values(
					errors.map((entry) => ({
						fingerprint: entry.fingerprint,
						reference: entry.reference,
						userId: entry.userId ?? null,
						status: entry.status,
						method: entry.method ?? null,
						path: entry.path ?? null,
						message: entry.message,
						stack: entry.stack ?? null,
						metadata: safeMetadata(entry.metadata),
						count: entry.count,
						lastSeen: entry.lastSeen
					}))
				)
				.onConflictDoUpdate({
					target: errorLog.fingerprint,
					set: {
						reference: sql.raw('excluded.reference'),
						userId: sql.raw('excluded.user_id'),
						method: sql.raw('excluded.method'),
						path: sql.raw('excluded.path'),
						count: sql`${errorLog.count} + ${sql.raw('excluded.count')}`,
						lastSeen: sql.raw('excluded.last_seen')
					}
				})
				.run();
		}
		consecutiveFlushFailures = 0;
	} catch (cause) {
		consecutiveFlushFailures += 1;
		console.error('Database logging failed; entries requeued for the next flush.', cause);
		const droppedActivities = Math.max(0, activityQueue.length + activities.length - MAX_REQUEUE);
		if (droppedActivities > 0) {
			activities.splice(0, droppedActivities).forEach(fallbackActivity);
		}
		activityQueue.unshift(...activities);

		for (const entry of errors) {
			const existing = errorQueue.get(entry.fingerprint);
			if (existing) {
				existing.count += entry.count;
				existing.lastSeen = entry.lastSeen > existing.lastSeen ? entry.lastSeen : existing.lastSeen;
			} else if (errorQueue.size < MAX_REQUEUE) {
				errorQueue.set(entry.fingerprint, entry);
			} else {
				fallbackError(entry);
			}
		}
	} finally {
		if (activityQueue.length > 0 || errorQueue.size > 0) schedule();
	}
};

/**
 * Delete activity and error records older than the retention window. This is
 * throttled so it can be called from request loads and the background worker
 * without adding a delete on every log flush.
 */
const PRUNE_BATCH = 500;
const PRUNE_MAX_BATCHES = 200;

const deleteExpiredInBatches = async (statement: (batchSize: number) => Promise<{ rowsAffected?: number | bigint }>) => {
	for (let batch = 0; batch < PRUNE_MAX_BATCHES; batch++) {
		const result = await statement(PRUNE_BATCH);
		if (Number(result.rowsAffected ?? 0) < PRUNE_BATCH) break;
	}
};

export const pruneExpiredLogs = async (options: { force?: boolean } = {}) => {
	if (!options.force && Date.now() - lastPrunedAt < PRUNE_INTERVAL_MS) return;
	if (pruning) return pruning;

	const cutoff = logRetentionCutoff();
	const cutoffMs = cutoff.getTime();
	const nowMs = Date.now();

	pruning = (async () => {
		await ensureOperationalSchema();
		await deleteExpiredInBatches((limit) =>
			db.run(sql`DELETE FROM activity_log WHERE id IN (SELECT id FROM activity_log WHERE created_at < ${cutoffMs} LIMIT ${limit})`)
		);
		await deleteExpiredInBatches((limit) =>
			db.run(sql`DELETE FROM error_log WHERE id IN (SELECT id FROM error_log WHERE last_seen < ${cutoffMs} LIMIT ${limit})`)
		);
		await deleteExpiredInBatches((limit) =>
			db.run(sql`DELETE FROM notification_log WHERE id IN (SELECT id FROM notification_log WHERE created_at < ${cutoffMs} LIMIT ${limit})`)
		);
		await deleteExpiredInBatches((limit) =>
			db.run(sql`DELETE FROM session WHERE id IN (SELECT id FROM session WHERE expires_at < ${nowMs} LIMIT ${limit})`)
		);
		await deleteExpiredInBatches((limit) =>
			db.run(sql`DELETE FROM verification WHERE id IN (SELECT id FROM verification WHERE expires_at < ${nowMs} LIMIT ${limit})`)
		);
		await deleteExpiredInBatches((limit) =>
			db.run(sql`DELETE FROM earn_task_completion WHERE id IN (SELECT id FROM earn_task_completion WHERE status IN ('pending', 'verified') AND started_at < ${nowMs - 3600_000} LIMIT ${limit})`)
		);
		lastPrunedAt = Date.now();
	})();

	try {
		await pruning;
	} catch (cause) {
		console.error('Log pruning failed.', cause);
	} finally {
		pruning = undefined;
	}
};

/** Remove every activity and error record, including any queued entries. */
export const clearLogs = async (userId?: string | null) => {
	await flushLogs().catch(() => undefined);
	if (timer) {
		clearTimeout(timer);
		timer = undefined;
	}
	activityQueue = [];
	errorQueue.clear();
	await ensureOperationalSchema();
	await db.delete(activityLog).run();
	await db.delete(errorLog).run();
	logActivity({
		userId: userId ?? null,
		action: 'admin.logs.clear',
		message: 'Cleared activity and error logs.'
	});
};