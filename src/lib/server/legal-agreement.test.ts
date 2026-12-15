import { describe, expect, it } from 'vitest';
import {
	createLegalAgreementValue,
	hasLegalAgreementCookie,
	LEGAL_AGREEMENT_COOKIE,
} from './legal-agreement.ts';

const SECRET = 'legal-test-secret-32-characters!!!!';
const NOW = 1_700_000_000_000;

describe('legal agreement cookie', () => {
	it('accepts a freshly minted signed value', () => {
		const value = createLegalAgreementValue(SECRET, NOW);
		const header = `other=1; ${LEGAL_AGREEMENT_COOKIE}=${value}`;

		expect(hasLegalAgreementCookie(header, SECRET, NOW)).toBe(true);
	});

	it('rejects tampered, expired, and foreign values', () => {
		const value = createLegalAgreementValue(SECRET, NOW);
		const header = (v: string) => `${LEGAL_AGREEMENT_COOKIE}=${v}`;

		expect(hasLegalAgreementCookie(header(value), 'wrong-secret-wrong-secret-32chars', NOW)).toBe(false);
		expect(hasLegalAgreementCookie(header(value), SECRET, NOW + 61 * 60 * 1000)).toBe(false);
		expect(hasLegalAgreementCookie(header(`${value}x`), SECRET, NOW)).toBe(false);
		expect(hasLegalAgreementCookie(header('garbage'), SECRET, NOW)).toBe(false);
		expect(hasLegalAgreementCookie(null, SECRET, NOW)).toBe(false);
		expect(hasLegalAgreementCookie('session=abc', SECRET, NOW)).toBe(false);
	});
});
