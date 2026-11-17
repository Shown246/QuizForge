import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import {wireColumn,wireQuery,wireValue} from './wire.mjs';
export const format = 'quizforge-logical-v1';
export const tables = ['auth.users','auth.identities','app_private.profiles','app_private.collections','app_private.quizzes','app_private.quiz_versions','app_private.attempts','app_private.attempt_answers','app_private.activity_events','app_private.request_deduplication','app_private.deletion_ledger','app_private.maintenance_jobs','app_private.operational_status','app_private.operational_metrics','app_private.capacity_observations'];
export const excluded = ['auth.sessions','auth.refresh_tokens','auth.one_time_tokens','auth.mfa_*','auth.flow_state','auth.audit_log_entries','app_private.email_outbox','app_private.email_send_reservations','app_private.rate_limit_buckets','app_private.recovery_sessions','expired unfinished attempts and their answers','Auth pending action tokens and pending address changes','provider settings, secrets, schedules and managed schema ownership'];
export const clearedAuth = { confirmation_token:'', recovery_token:'', email_change_token_new:'', email_change_token_current:'', phone_change_token:'', reauthentication_token:'', email_change:'', phone_change:'', email_change_confirm_status:0, confirmation_sent_at:null, recovery_sent_at:null, email_change_sent_at:null, phone_change_sent_at:null, reauthentication_sent_at:null };
export const hash = value => createHash('sha256').update(value).digest('hex');
export async function securityCatalog(db) {
    const { rows } = await db.query(`select jsonb_build_object(
      'roles',(select jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'bypass',rolbypassrls,'super',rolsuper,'inherit',rolinherit) order by rolname) from pg_roles where rolname in ('quizforge_learner','quizforge_operator')),
      'tables',(select jsonb_agg(jsonb_build_object('name',relname,'rls',relrowsecurity,'forced',relforcerowsecurity,'owner',pg_get_userbyid(relowner),'acl',relacl::text) order by relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relkind='r'),
      'policies',(select jsonb_agg(to_jsonb(p) order by tablename,policyname) from pg_policies p where schemaname='app_private'),
      'constraints',(select jsonb_agg(jsonb_build_object('table',c.relname,'name',con.conname,'definition',pg_get_constraintdef(con.oid)) order by c.relname,con.conname) from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private'),
      'indexes',(select jsonb_agg(to_jsonb(i) order by tablename,indexname) from pg_indexes i where schemaname='app_private'),
      'functions',(select jsonb_agg(jsonb_build_object('name',p.oid::regprocedure::text,'definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(proowner),'acl',proacl::text) order by n.nspname,proname,pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid=pronamespace where n.nspname='app_private' or (n.nspname='public' and proname like 'quizforge_%')),
      'triggers',(select jsonb_agg(jsonb_build_object('table',c.relname,'name',tgname,'enabled',tgenabled,'definition',pg_get_triggerdef(t.oid)) order by n.nspname,c.relname,tgname) from pg_trigger t join pg_class c on c.oid=tgrelid join pg_namespace n on n.oid=c.relnamespace where not tgisinternal and (n.nspname='app_private' or (n.nspname='auth' and tgname like 'quizforge_%')))
    ) as catalog`);
    return rows[0].catalog;
}
export async function columnSignature(db) {
    return (await db.query("select table_schema,table_name,column_name,udt_name,is_nullable,is_generated,column_default from information_schema.columns where (table_schema||'.'||table_name)=any($1::text[]) order by table_schema,table_name,ordinal_position", [tables])).rows;
}
export async function migrationSources(db) {
    const applied = (await db.query('select name,sha256 from quizforge_migrations.history order by name')).rows;
    const files = (await readdir('supabase/migrations')).filter(n => /^\d+.*\.sql$/.test(n)).sort();
    if (files.length !== applied.length || files.some((name,i) => name !== applied[i].name)) throw new Error('Export requires exactly the applied migration set.');
    const sources = [];
    for (const entry of applied) { const sql = await readFile(`supabase/migrations/${entry.name}`, 'utf8'); if (hash(sql) !== entry.sha256) throw new Error('Applied migration source mismatch.'); sources.push({ ...entry, sql }); }
    return sources;
}
// Caller owns a READ ONLY REPEATABLE READ transaction. No content is logged.
export async function* snapshotLines(db, { projectRef, ownerIds = null, commit = null,fetchRows=1000 } = {}) {
    if(!Number.isInteger(fetchRows)||fetchRows<1||fetchRows>1000)throw new Error('Invalid bounded cursor batch.');
    await db.query("set local timezone='UTC'");
    const inventory=(await db.query("select table_schema||'.'||table_name as name from information_schema.tables where table_schema='app_private' and table_type='BASE TABLE' order by table_name")).rows.map(r=>r.name).sort();
    const expected=[...tables.filter(t=>t.startsWith('app_private.')),...excluded.filter(t=>t.startsWith('app_private.'))].sort();
    if(JSON.stringify(inventory)!==JSON.stringify(expected))throw new Error('Unreviewed application table in export inventory.');
    const meta = (await db.query("select transaction_timestamp() as snapshot_at,current_setting('server_version') as postgres_version,txid_current_snapshot()::text as snapshot,pg_database_size(current_database())::text as database_bytes")).rows[0];
    const columns = await columnSignature(db); const migrations = await migrationSources(db); const catalog = await securityCatalog(db);
    if (columns.filter(c => c.table_schema === 'auth' && c.table_name === 'users').some(c => /token/.test(c.column_name) && !(c.column_name in clearedAuth))) throw new Error('Unreviewed managed Auth token column.');
    const header = { type:'header',format,projectRef,snapshotAt:new Date(meta.snapshot_at).toISOString(),postgresVersion:meta.postgres_version,snapshot:meta.snapshot,databaseBytes:Number(meta.database_bytes),commit,tools:{node:process.versions.node,pg:JSON.parse(await readFile('node_modules/pg/package.json','utf8')).version,age:'1.3.2',wire:'compact-text-v1'},tables,excluded,columns,migrations,catalog,catalogHash:hash(JSON.stringify(catalog)),partial:ownerIds !== null };
    yield JSON.stringify(header) + '\n';
    const manifest = [];const attemptOwners=new Map();
    for (const table of tables) {
        const tableColumns=columns.filter(c=>`${c.table_schema}.${c.table_name}`===table);
        const projection=tableColumns.map(c=>{
            if(table==='app_private.attempt_answers' && c.column_name==='owner_id')return 'null::text as owner_id';
            if(table==='app_private.attempt_answers' && c.column_name==='attempt_id')return `case when lag(t.attempt_id) over(order by t.attempt_id,t.question_id) is distinct from t.attempt_id then encode(pg_catalog.uuid_send(t.attempt_id),'base64') end as attempt_id`;
            const cleared=table==='auth.users' && c.column_name in clearedAuth;
            return wireColumn(c,cleared?`${clearedAuth[c.column_name]===null?'null':typeof clearedAuth[c.column_name]==='number'?String(clearedAuth[c.column_name]):"''"}::${c.udt_name}`:undefined);
        }).join(',');
        let predicate = 'true';
        if (table === 'app_private.attempts') predicate = "(t.status='completed' or t.expires_at>transaction_timestamp())";
        if (table === 'app_private.attempt_answers') predicate = "exists(select 1 from app_private.attempts a where a.id=t.attempt_id and (a.status='completed' or a.expires_at>transaction_timestamp()))";
        if (table === 'app_private.request_deduplication') predicate = "(t.expires_at>transaction_timestamp() or t.operation in ('quiz-create','quiz-retired','attempt-retired'))";
        if (table === 'app_private.activity_events') predicate = "t.occurred_at>transaction_timestamp()-interval '90 days'";
        const global = ['app_private.operational_status','app_private.operational_metrics','app_private.capacity_observations'].includes(table);
        const owner = table === 'auth.users' ? 'id' : table === 'auth.identities' || table === 'app_private.profiles' ? 'user_id' : 'owner_id';
        if (ownerIds && !global) predicate += table === 'app_private.maintenance_jobs' ? " and exists(select 1 from app_private.deletion_ledger l where l.id=t.deletion_id and l.owner_id=any($1::uuid[]))" : ` and t.${owner}=any($1::uuid[])`;
        let query = `select ${projection} from ${table} t where ${predicate}`;
        // Excluding expired drafts must not make their old start keys reusable.
        if (table === 'app_private.request_deduplication'){
            const retired={owner_id:'a.owner_id',operation:"'attempt-retired'::text",resource_id:'a.quiz_id',key:'a.start_key',payload_hash:'a.start_hash',outcome:"'{}'::jsonb",expires_at:"transaction_timestamp()+interval '14 days'"};
            if(tableColumns.some(c=>!retired[c.column_name]))throw new Error('Unreviewed retired-key column.');
            query+=` union all select ${tableColumns.map(c=>wireColumn(c,retired[c.column_name])).join(',')} from app_private.attempts a where a.status<>'completed' and a.expires_at<=transaction_timestamp() ${ownerIds ? 'and a.owner_id=any($1::uuid[])' : ''} and not exists(select 1 from app_private.request_deduplication r where r.owner_id=a.owner_id and r.operation='attempt-retired' and r.key=a.start_key and r.resource_id=a.quiz_id)`;
        }
        if(table==='app_private.attempt_answers')query+=' order by t.attempt_id,t.question_id';
        let batch=fetchRows;
        if(['auth.users','auth.identities','app_private.quiz_versions','app_private.request_deduplication'].includes(table)){
            const maximum=(await db.query(`select coalesce(max(octet_length(to_jsonb(t)::text)),1)::int bytes from ${table} t where ${predicate}`,ownerIds&&!global?[ownerIds]:[])).rows[0].bytes;
            // Bound large JSON/Unicode batches by an 8 MiB estimated decoded
            // buffer, instead of paying one remote round trip per tiny batch.
            batch=Math.max(1,Math.min(fetchRows,Math.floor(8*1024*1024/Math.max(4096,maximum*2))));
        }
        const digest = createHash('sha256'); let count = 0;
        await db.query(`declare backup_rows no scroll cursor for ${query}`, ownerIds && !global ? [ownerIds] : []);
        let previousAttemptId;
        try {
            while (true) {
                const { rows,fields } = await db.query({...wireQuery,text:`fetch forward ${batch} from backup_rows`}); if (!rows.length) break;
                if(fields.length!==tableColumns.length || fields.some((f,i)=>f.format!=='text'||f.name!==tableColumns[i].column_name))throw new Error('Unexpected backup wire shape.');
                for (const values of rows) {
                    const row=Object.fromEntries(tableColumns.map((c,i)=>[c.column_name,wireValue(c.udt_name,values[i])]));
                    if(table==='app_private.attempts')attemptOwners.set(row.id,row.owner_id);
                    if(table==='app_private.attempt_answers'){
                        row.attempt_id??=previousAttemptId;previousAttemptId=row.attempt_id;
                        // The enforced composite owner FK makes this derivation
                        // exact; the retained attempt inventory must be complete.
                        row.owner_id=attemptOwners.get(row.attempt_id);if(!row.owner_id)throw new Error('Answer refers to an omitted attempt.');
                    }
                    const line = JSON.stringify({ type:'row',table,row }) + '\n'; digest.update(line); count++; yield line;
                }
            }
        } finally { await db.query('close backup_rows'); }
        manifest.push({ table,count,sha256:digest.digest('hex') });
    }
    yield JSON.stringify({ type:'manifest',format,snapshotAt:header.snapshotAt,tables:manifest,headerHash:hash(JSON.stringify(header)) }) + '\n';
}
