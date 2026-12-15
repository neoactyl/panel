import { describe, expect, it } from "vitest";
import { EMAIL_EVENTS, emailEventForNotificationKind, findEmailEvent } from "./events.ts";

describe("email events", () => {
	it("finds events by setting key", () => {
		expect(findEmailEvent("email.events.passwordReset")?.templateKey).toBe("password-reset");
		expect(findEmailEvent("email.events.doesNotExist")).toBeUndefined();
	});

	it("maps notification kinds to their email events", () => {
		expect(emailEventForNotificationKind("billing.due")?.key).toBe("email.events.serverExpiringSoon");
		expect(emailEventForNotificationKind("billing.suspended")?.key).toBe("email.events.serverSuspended");
		expect(emailEventForNotificationKind("billing.deleted")?.key).toBe("email.events.serverDeleted");
		expect(emailEventForNotificationKind("gift")?.key).toBe("email.events.giftReceived");
		expect(emailEventForNotificationKind("unknown.kind")).toBeUndefined();
	});

	it("every event references a unique setting key", () => {
		const keys = EMAIL_EVENTS.map((event) => event.key);
		expect(new Set(keys).size).toBe(keys.length);
	});
});
