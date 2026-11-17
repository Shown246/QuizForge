import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { target } from './database.mjs';
export function admin() { target(); return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_ADMIN_KEY, { auth: { persistSession: false, autoRefreshToken: false } }); }
export async function createFixtures() { const client = admin(); const users = []; try {
    for (const verified of [true, true, false]) {
        const { data, error } = await client.auth.admin.createUser({ email: `m0-${randomUUID()}@example.invalid`, password: randomUUID() + 'aA1!', email_confirm: verified });
        if (error)
            throw error;
        users.push(data.user);
    }
    return users;
}
catch (error) {
    for (const user of users)
        await client.auth.admin.deleteUser(user.id);
    throw error;
} }
export async function removeFixtures(db, users) { for (const user of users) {
    await db.query('delete from app_private.profiles where user_id=$1', [user.id]);
    const { error } = await admin().auth.admin.deleteUser(user.id);
    if (error)
        throw error;
} }
