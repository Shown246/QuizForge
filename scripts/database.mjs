import pg from 'pg';
import { readFileSync } from 'node:fs';
export function target() {
    const app = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    const ref = app.hostname.split('.')[0];
    const expected = process.env.SUPABASE_DEV_PROJECT_REF ?? ref;
    if (!/^[a-z]{20}$/.test(ref) || ref !== expected)
        throw new Error('Development project reference mismatch.');
    const connectionString = process.env.SUPABASE_DB_URL;
    if (!connectionString)
        throw new Error('Missing SUPABASE_DB_URL.');
    const db = new URL(connectionString);
    if (!db.hostname.includes(ref) && decodeURIComponent(db.username) !== `postgres.${ref}`)
        throw new Error('Database does not match the configured development project.');
    if (db.port && db.port !== '5432')
        throw new Error('Use direct or session pooler port 5432.');
    db.searchParams.delete('sslmode');
    return { connectionString: db.toString(), ssl: { rejectUnauthorized: true, ca: readFileSync(new URL('../supabase/certs/prod-ca-2021.crt', import.meta.url), 'utf8') }, connectionTimeoutMillis: 15000 };
}
export async function connect() { const client = new pg.Client(target()); await client.connect(); return client; }
export function safeFailure(error) { console.error(`Database command failed (${error?.code ?? 'connection/configuration error'}). Credentials and SQL details withheld.`); process.exitCode = 1; }
