import {
	createCipheriv,
	createDecipheriv,
	createHash,
	hkdfSync,
	randomBytes,
} from 'node:crypto';

const PREFIX = 'v2';
const LEGACY_PREFIX = 'v1';
const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

const derive = (value: string) => createHash('sha256').update(value, 'utf8').digest();

const deriveCurrent = (value: string) =>
	Buffer.from(
		hkdfSync('sha256', value, 'neoactyl-settings-v2', 'settings-encryption', 32)
	);

// Use `process.env` directly so this module keeps working when it is reached
// from the production entry point, which loads before SvelteKit's env helper.
const secretValue = () => {
	const secret =
		process.env.SETTINGS_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;

	if (!secret) {
		throw new Error('SETTINGS_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set.');
	}

	return secret;
};

const key = () => deriveCurrent(secretValue());
const legacyKey = () => derive(secretValue());

const hasVersionPrefix = (value: string) =>
	value.startsWith(`${PREFIX}:`) || value.startsWith(`${LEGACY_PREFIX}:`);

export const isEncryptedSecret = (value: string) => value.startsWith(`${PREFIX}:`);

const decryptWith = (value: string, prefix: string, derivedKey: Buffer): string => {
	const parts = value.split(':');
	const [, iv, tag, ciphertext] = parts;

	if (parts[0] !== prefix || parts.length !== 4 || !iv || !tag || !ciphertext) {
		throw new Error('Encrypted secret has an invalid format.');
	}

	const decipher = createDecipheriv(ALGORITHM, derivedKey, Buffer.from(iv, 'base64'));
	decipher.setAuthTag(Buffer.from(tag, 'base64'));

	return Buffer.concat([
		decipher.update(Buffer.from(ciphertext, 'base64')),
		decipher.final()
	]).toString('utf8');
};

export const encryptSecret = (plaintext: string): string => {
	if (!plaintext) return '';

	if (isEncryptedSecret(plaintext)) return plaintext;

	let value = plaintext;
	if (plaintext.startsWith(`${LEGACY_PREFIX}:`)) {
		try {
			value = decryptWith(plaintext, LEGACY_PREFIX, legacyKey());
		} catch {
			value = plaintext;
		}
	}

	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv(ALGORITHM, key(), iv);
	const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
	const tag = cipher.getAuthTag();

	return [PREFIX, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(
		':'
	);
};

export const decryptSecret = (value: string): string => {
	if (!value) return '';
	if (!hasVersionPrefix(value)) return value;

	if (value.startsWith(`${PREFIX}:`)) {
		return decryptWith(value, PREFIX, key());
	}

	return decryptWith(value, LEGACY_PREFIX, legacyKey());
};
