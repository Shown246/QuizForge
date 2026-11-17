import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/operations/*.live.{ts,mjs}'], fileParallelism: false, testTimeout: 180000 }, resolve: { alias: { 'server-only': new URL('./tests/fixtures/server-only.ts', import.meta.url).pathname } } });
