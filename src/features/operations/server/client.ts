import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { publicConfig } from '../../../lib/config/public';
import type { Database } from '../../../lib/db/database.types';
export function operationalClient(timeoutMs?: number) { const key = process.env.SUPABASE_ADMIN_KEY; if (!key)
    throw new Error('Missing operational credential.'); return createClient<Database>(publicConfig().url, key, { auth: { persistSession: false, autoRefreshToken: false }, ...(timeoutMs ? {global:{fetch:(input:RequestInfo | URL,init?:RequestInit) => fetch(input,{...init,signal:AbortSignal.timeout(timeoutMs)})}} : {}) }); }
