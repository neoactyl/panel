import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';

export const LEGAL_AGREEMENT_COOKIE = 'neoactyl-legal-agreed';

const AGREEMENT_TTL_MS = 60 * 60 * 1000;

const sign = (secret: string, payload: string): string =>
	createHmac('sha256', secret).update(payload).digest('base64url');

export const createLegalAgreementValue = (secret: string, now = Date.now()): string => {
	const expiresAt = String(now + AGREEMENT_TTL_MS);
	return `${expiresAt}.${sign(secret, expiresAt)}`;
};

export const hasLegalAgreementCookie = (
	cookieHeader: string | null,
	secret: string,
	now = Date.now(),
): boolean => {
	if (!cookieHeader) return false;

	const pair = cookieHeader
		.split(';')
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${LEGAL_AGREEMENT_COOKIE}=`));
	const value = pair?.slice(LEGAL_AGREEMENT_COOKIE.length + 1);
	if (!value) return false;

	const [expiresAt, signature] = value.split('.');
	if (!expiresAt || !signature) return false;

	const expires = Number(expiresAt);
	if (!Number.isFinite(expires) || expires <= now) return false;

	const expected = sign(secret, expiresAt);
	if (expected.length !== signature.length) return false;

	return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
};

export const setLegalAgreementCookie = (
	cookies: Cookies,
	secret: string,
	secure: boolean,
): void => {
	cookies.set(LEGAL_AGREEMENT_COOKIE, createLegalAgreementValue(secret), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: AGREEMENT_TTL_MS / 1000,
	});
};
