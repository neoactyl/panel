import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	resolve: {
		alias: {
			// SvelteKit virtual modules have no resolver outside the SvelteKit
			// Vite pipeline; point tests at process.env-backed stubs so modules
			// importing config/env.ts load without per-file mocks.
			'$app/env/private': fileURLToPath(
				new URL('./src/lib/server/config/env-private.stub.ts', import.meta.url),
			),
			'$app/env': fileURLToPath(new URL('./src/lib/server/config/env.stub.ts', import.meta.url)),
		},
	},
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		coverage: {
			provider: 'v8',
			include: ['src/lib/server/**/*.ts'],
			exclude: ['src/**/*.test.ts', 'src/lib/server/config/*.stub.ts'],
			reporter: ['text-summary'],
			thresholds: {
				lines: 37,
				statements: 35,
				functions: 29,
				branches: 25,
			},
		},
	},
});
