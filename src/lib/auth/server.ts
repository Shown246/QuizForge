import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { publicConfig } from '../config/public';
import type { Database } from '../db/database.types';
export async function callerClient() { const jar = await cookies(); const { url, key } = publicConfig(); return createServerClient<Database>(url, key, { cookies: { getAll: () => jar.getAll(), setAll: values => { try {
            for (const { name, value, options } of values)
                jar.set(name, value, { ...options, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
        }
        catch { /* Server components cannot write cookies; proxy refreshes them. */ } } } }); }
