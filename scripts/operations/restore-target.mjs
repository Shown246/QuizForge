import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import pg from 'pg';

// Deliberately separate from database.mjs: source development commands must
// never inherit a restore target by replacing their environment variables.
export async function restoreTarget(sourceRef, expectedRef) {
    const values=parseEnv(await readFile('.local/restore-target.env','utf8'));
    const ref=values.RESTORE_PROJECT_REF;
    if(!/^[a-z]{20}$/.test(sourceRef??'') || !/^[a-z]{20}$/.test(ref??'') || ref!==expectedRef || ref===sourceRef)throw new Error('Explicit distinct restore project required.');
    if(values.RESTORE_APP_URL!==`https://${ref}.supabase.co` || values.RESTORE_DB_USER!==`postgres.${ref}` || values.RESTORE_DB_PORT!=='5432' || !/^aws-\d+-[a-z]+-[a-z]+-\d+\.pooler\.supabase\.com$/.test(values.RESTORE_DB_HOST??''))throw new Error('Copy the actual session pooler details from the restore project.');
    const password=(await readFile('.local/restore-password.txt','utf8')).trim();
    if(!password)throw new Error('Restore password unavailable.');
    const options={host:values.RESTORE_DB_HOST,user:values.RESTORE_DB_USER,port:5432,database:'postgres',password,connectionTimeoutMillis:15000,ssl:{rejectUnauthorized:true,ca:await readFile(new URL('../../supabase/certs/prod-ca-2021.crt',import.meta.url),'utf8')}};
    return {ref,url:values.RESTORE_APP_URL,publishableKey:values.RESTORE_PUBLISHABLE_KEY,adminKey:values.RESTORE_ADMIN_KEY,async connect(){const db=new pg.Client(options);try{await db.connect();return db;}catch(error){await db.end().catch(()=>{});throw error;}}};
}

export async function requireCleanTarget(db) {
    const result=await db.query("select (select count(*)::int from auth.users) users,exists(select 1 from pg_namespace where nspname in ('app_private','quizforge_migrations')) application,exists(select 1 from pg_roles where rolname in ('quizforge_learner','quizforge_operator')) roles");
    if(result.rows[0].users!==0 || result.rows[0].application || result.rows[0].roles)throw new Error('Restore requires a fresh empty project; no reset or overwrite is permitted.');
}

export async function migrateArchive(db,verified) {
    await requireCleanTarget(db);
    await db.query('create schema quizforge_migrations; revoke all on schema quizforge_migrations from public,anon,authenticated; create table quizforge_migrations.history(name text primary key,sha256 text not null,applied_at timestamptz not null default now())');
    for(const migration of verified.header.migrations){
        await db.query(migration.sql);
        await db.query('insert into quizforge_migrations.history(name,sha256) values($1,$2)',[migration.name,migration.sha256]);
    }
}
