import type { SupabaseClient, User } from '@supabase/supabase-js';
import type pg from 'pg';
export function admin(): SupabaseClient;
export function createFixtures(): Promise<User[]>;
export function removeFixtures(db: pg.Client, users: User[]): Promise<void>;
