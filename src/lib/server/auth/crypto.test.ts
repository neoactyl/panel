import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, isEncryptedSecret } from "./crypto.ts";

const KEY = "test-encryption-key-32-characters!!";

afterEach(() => {
	delete process.env.SETTINGS_ENCRYPTION_KEY;
	delete process.env.BETTER_AUTH_SECRET;
});

describe("secret encryption", () => {
	it("round-trips values through the current v2 format", () => {
		process.env.SETTINGS_ENCRYPTION_KEY = KEY;

		const encrypted = encryptSecret("panel-token-value");

		expect(encrypted.startsWith("v2:")).toBe(true);
		expect(isEncryptedSecret(encrypted)).toBe(true);
		expect(decryptSecret(encrypted)).toBe("panel-token-value");
	});

	it("produces distinct ciphertexts for the same plaintext", () => {
		process.env.SETTINGS_ENCRYPTION_KEY = KEY;

		expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
	});

	it("still decrypts legacy v1 ciphertexts and upgrades them", () => {
		process.env.SETTINGS_ENCRYPTION_KEY = KEY;

		const legacyKey = createHash("sha256").update(KEY, "utf8").digest();
		const iv = randomBytes(12);
		const cipher = createCipheriv("aes-256-gcm", legacyKey, iv);
		const ciphertext = Buffer.concat([cipher.update("legacy-value", "utf8"), cipher.final()]);
		const v1 = ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ciphertext.toString("base64")].join(":");

		expect(decryptSecret(v1)).toBe("legacy-value");

		const upgraded = encryptSecret(v1);
		expect(upgraded.startsWith("v2:")).toBe(true);
		expect(decryptSecret(upgraded)).toBe("legacy-value");
	});

	it("encrypts plaintext that merely starts with v1:", () => {
		process.env.SETTINGS_ENCRYPTION_KEY = KEY;

		const tricky = "v1:not-actually-encrypted";
		expect(decryptSecret(encryptSecret(tricky))).toBe(tricky);
	});

	it("passes through empty and plaintext values on decrypt", () => {
		process.env.SETTINGS_ENCRYPTION_KEY = KEY;

		expect(decryptSecret("")).toBe("");
		expect(decryptSecret("plain-value")).toBe("plain-value");
		expect(encryptSecret("")).toBe("");
	});

	it("falls back to BETTER_AUTH_SECRET when no dedicated key is set", () => {
		process.env.BETTER_AUTH_SECRET = KEY;

		const encrypted = encryptSecret("fallback-value");
		expect(decryptSecret(encrypted)).toBe("fallback-value");
	});
});
