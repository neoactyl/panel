import { describe, expect, it } from "vitest";
import {
	banSchema,
	deleteSchema,
	emptySchema,
	loginSchema,
	passwordSchema,
	profileSchema,
	registerSchema,
	roleSchema,
	softwarePolicySchema,
	storefrontItemSchema,
	userQuotaSchema
} from "./schemas.ts";

describe("auth schemas", () => {
	it("emptySchema accepts an empty object", () => {
		expect(emptySchema.parse({})).toEqual({});
	});

	it("loginSchema requires a valid email and a password", () => {
		expect(loginSchema.safeParse({ email: "a@b.com", password: "x" }).success).toBe(true);
		expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
		expect(loginSchema.safeParse({ email: "a@b.com", password: "" }).success).toBe(false);
	});

	it("registerSchema enforces password length and confirmation", () => {
		const valid = {
			name: "Ada",
			email: "ada@example.com",
			password: "password123",
			confirmPassword: "password123"
		};
		expect(registerSchema.safeParse(valid).success).toBe(true);
		expect(registerSchema.safeParse({ ...valid, password: "short", confirmPassword: "short" }).success).toBe(false);
		expect(registerSchema.safeParse({ ...valid, confirmPassword: "different1" }).success).toBe(false);
	});

	it("passwordSchema enforces matching new passwords", () => {
		const valid = { currentPassword: "old-password", newPassword: "new-password", confirmPassword: "new-password" };
		expect(passwordSchema.safeParse(valid).success).toBe(true);
		expect(passwordSchema.safeParse({ ...valid, confirmPassword: "nope-nope" }).success).toBe(false);
	});

	it("profileSchema trims and bounds the name", () => {
		expect(profileSchema.parse({ name: "  Ada  " }).name).toBe("Ada");
		expect(profileSchema.safeParse({ name: "A" }).success).toBe(false);
	});
});

describe("admin schemas", () => {
	it("roleSchema only accepts admin/user roles", () => {
		expect(roleSchema.safeParse({ userId: "u1", role: "admin" }).success).toBe(true);
		expect(roleSchema.safeParse({ userId: "u1", role: "superuser" }).success).toBe(false);
	});

	it("banSchema coerces the banned flag", () => {
		expect(banSchema.parse({ userId: "u1", banned: "true" }).banned).toBe(true);
		expect(banSchema.parse({ userId: "u1", banned: "false" }).banned).toBe(false);
	});

	it("deleteSchema defaults panel-account deletion off", () => {
		expect(deleteSchema.parse({ userId: "u1" }).deletePanelAccount).toBe(false);
	});

	it("userQuotaSchema accepts empty strings as null limits", () => {
		const parsed = userQuotaSchema.parse({
			userId: "u1",
			cpu: "",
			memory: "2048",
			disk: "",
			maxServers: "",
			maxDatabases: "",
			maxAllocations: ""
		});
		expect(parsed.cpu).toBeNull();
		expect(parsed.memory).toBe(2048);
	});
});
