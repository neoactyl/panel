import { describe, expect, it } from 'vitest';
import {
	adapterLimiter,
	afkSessionLimiter,
	authLimiter,
	creditsLimiter,
	downloadLimiter,
	limiterFor,
	rewardsLimiter,
	setupLimiter,
} from './request-limiters.ts';

describe('limiterFor', () => {
	it('routes server downloads on GET only', () => {
		expect(limiterFor('GET', '/api/servers/abc/files/download')).toBe(downloadLimiter);
		expect(limiterFor('GET', '/api/servers/abc/backups/bak1/download')).toBe(downloadLimiter);
		expect(limiterFor('POST', '/api/servers/abc/files/download')).toBeUndefined();
		expect(limiterFor('GET', '/api/servers/abc/files/list')).toBeUndefined();
	});

	it('limits setup and auth posts', () => {
		expect(limiterFor('POST', '/setup')).toBe(setupLimiter);
		expect(limiterFor('POST', '/auth/login')).toBe(authLimiter);
		expect(limiterFor('POST', '/auth/register')).toBe(authLimiter);
		expect(limiterFor('POST', '/api/auth/sign-in/email')).toBe(authLimiter);
		expect(limiterFor('GET', '/auth/login')).toBeUndefined();
	});

	it('limits the adapter RPC, AFK session, credits, and reward posts', () => {
		expect(limiterFor('POST', '/api/adapter')).toBe(adapterLimiter);
		expect(limiterFor('POST', '/api/afk/session')).toBe(afkSessionLimiter);
		expect(limiterFor('POST', '/credits')).toBe(creditsLimiter);
		expect(limiterFor('POST', '/afk')).toBe(rewardsLimiter);
		expect(limiterFor('POST', '/rewards')).toBe(rewardsLimiter);
		expect(limiterFor('POST', '/invite')).toBe(rewardsLimiter);
		expect(limiterFor('POST', '/j4r')).toBe(rewardsLimiter);
	});

	it('exempts signed internal AFK ingest and unknown routes', () => {
		expect(limiterFor('POST', '/api/afk/internal/ingest')).toBeUndefined();
		expect(limiterFor('POST', '/dashboard')).toBeUndefined();
		expect(limiterFor('GET', '/')).toBeUndefined();
	});
});
