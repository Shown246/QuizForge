import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect, safeFailure } from './database.mjs';
export async function migrate() { const db = await connect(); try {
    await db.query("select pg_advisory_lock(hashtextextended('quizforge:migrations',0))");
    await db.query('create schema if not exists quizforge_migrations; revoke all on schema quizforge_migrations from public, anon, authenticated; create table if not exists quizforge_migrations.history(name text primary key, sha256 text not null, applied_at timestamptz not null default now())');
    for (const name of (await readdir('supabase/migrations')).filter(n => /^\d+.*\.sql$/.test(n)).sort()) {
        const sql = await readFile(`supabase/migrations/${name}`, 'utf8');
        const hash = createHash('sha256').update(sql).digest('hex');
        const old = await db.query('select sha256 from quizforge_migrations.history where name=$1', [name]);
        if (old.rowCount) {
            if (old.rows[0].sha256 !== hash)
                throw new Error('Applied migration checksum mismatch.');
            continue;
        }
        await db.query('begin');
        try {
            await db.query(sql);
            await db.query('insert into quizforge_migrations.history(name,sha256) values($1,$2)', [name, hash]);
            await db.query('commit');
            console.log(`Applied ${name}`);
        }
        catch (error) {
            await db.query('rollback');
            throw error;
        }
    }
}
finally {
    await db.end();
} }
if (process.argv[1]?.endsWith('migrate.mjs'))
    try {
        await migrate();
    }
    catch (error) {
        safeFailure(error);
    }
