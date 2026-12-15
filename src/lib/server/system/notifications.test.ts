import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

type NotificationsModule = typeof import("./notifications.ts");

let notifications: NotificationsModule;
let readNotifications: () => Promise<Array<{ kind: string; title: string; body: string }>>;

beforeAll(async () => {
	const dir = mkdtempSync(join(tmpdir(), "neoactyl-notifications-"));
	process.env.DATABASE_URL = `file:${join(dir, "test.db")}`;
	process.env.BETTER_AUTH_SECRET = "test-secret-that-is-longer-than-32-characters";

	const { db } = await import("#lib/server/db/index.ts");
	const { sql } = await import("drizzle-orm");
	await db.run(sql`CREATE TABLE IF NOT EXISTS user (
		id TEXT PRIMARY KEY NOT NULL,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE,
		email_verified INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL DEFAULT 0,
		updated_at INTEGER NOT NULL DEFAULT 0
	)`);
	await db.run(
		sql`INSERT INTO user (id, name, email) VALUES ('user-1', 'Test User', 'test@example.com')`
	);

	const { ensureOperationalSchema } = await import("#lib/server/db/bootstrap.ts");
	await ensureOperationalSchema();

	const { notificationLog } = await import("#lib/server/db/operational-schema.ts");
	readNotifications = () => db.select().from(notificationLog);

	notifications = await import("./notifications.ts");
});

describe("notifyUser", () => {
	it("stores the in-app notification row", async () => {
		await notifications.notifyUser({
			userId: "user-1",
			kind: "test.kind",
			title: "Hello",
			body: "World",
			url: "/credits"
		});

		const rows = await readNotifications();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ kind: "test.kind", title: "Hello", body: "World" });
	});

	it("defaults the body to an empty string", async () => {
		await notifications.notifyUser({ userId: "user-1", kind: "test.empty", title: "No body" });

		const rows = await readNotifications();
		expect(rows[1]?.body).toBe("");
	});
});
