// Vitest alias target for $app/server (see vitest.config.ts).
// There is no live request event under test; modules that call
// getRequestEvent() outside a request fail loudly, as in production.
export const getRequestEvent = (): never => {
	throw new Error('not in a request');
};
