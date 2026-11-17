import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/integration/**/*.test.ts'], fileParallelism: false, testTimeout: 45000, hookTimeout: 45000 }, resolve: { alias: { 'server-only': new URL('./tests/fixtures/server-only.ts', import.meta.url).pathname } } });
