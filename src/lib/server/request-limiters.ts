import { RetryAfterRateLimiter } from 'sveltekit-rate-limiter/server';

export const authLimiter = new RetryAfterRateLimiter({
	IP: [30, '10m'],
	IPUA: [12, '10m'],
});

export const setupLimiter = new RetryAfterRateLimiter({
	IP: [15, '15m'],
	IPUA: [6, '15m'],
});

export const adapterLimiter = new RetryAfterRateLimiter({
	IPUA: [120, 'm'],
});

export const rewardsLimiter = new RetryAfterRateLimiter({
	IPUA: [60, 'm'],
});

export const afkSessionLimiter = new RetryAfterRateLimiter({
	IP: [40, '10m'],
	IPUA: [20, '10m'],
});

// Voucher redemption and credit gifting live under /credits. Keep the limit
// tight so short voucher codes cannot be brute-forced.
export const creditsLimiter = new RetryAfterRateLimiter({
	IP: [60, '10m'],
	IPUA: [20, '10m'],
});

export const downloadLimiter = new RetryAfterRateLimiter({
	IP: [180, 'm'],
	IPUA: [120, 'm'],
});

export const limiterFor = (method: string, pathname: string) => {
	if (
		method === 'GET' &&
		pathname.startsWith('/api/servers/') &&
		pathname.endsWith('/download')
	) {
		return downloadLimiter;
	}

	if (method !== 'POST') return undefined;

	if (pathname === '/setup') return setupLimiter;
	if (
		pathname.startsWith('/auth/login') ||
		pathname.startsWith('/auth/register') ||
		pathname.startsWith('/auth/forgot-password') ||
		pathname.startsWith('/auth/reset-password')
	) {
		return authLimiter;
	}
	if (pathname.startsWith('/api/auth/')) return authLimiter;
	if (pathname === '/api/adapter') return adapterLimiter;
	// The gateway signs every internal request; the browser cannot reach it.
	if (pathname.startsWith('/api/afk/internal/')) return undefined;
	if (pathname === '/api/afk/session') return afkSessionLimiter;
	if (pathname.startsWith('/credits')) return creditsLimiter;
	if (
		pathname.startsWith('/afk') ||
		pathname.startsWith('/rewards') ||
		pathname.startsWith('/invite') ||
		pathname.startsWith('/j4r')
	) {
		return rewardsLimiter;
	}

	return undefined;
};
