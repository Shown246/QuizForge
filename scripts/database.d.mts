import type pg from 'pg';
export function connect(): Promise<pg.Client>;
export function target(): pg.ClientConfig;
export function safeFailure(error: unknown): void;
