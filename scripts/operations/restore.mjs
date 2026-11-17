import { createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ageProcess } from './age.mjs';
import { format, tables, clearedAuth, columnSignature, securityCatalog, hash } from './snapshot.mjs';

export async function* archiveRecords(filename, identity) {
    if (!identity || path.resolve(identity).startsWith(path.resolve(process.cwd())+path.sep)) throw new Error('Keep the decryption identity outside the repository.');
    const {child,complete}=await ageProcess(['--decrypt','--identity',path.resolve(identity)]);
    const unzip=createGunzip(); const feeder=pipeline(createReadStream(filename),child.stdin); const decoder=pipeline(child.stdout,unzip);
    feeder.catch(()=>{});decoder.catch(()=>{});let pending='';let total=0;
    try {
        // UTF-8 decoding must preserve multi-byte Bangla characters across chunks.
        const text=new TextDecoder('utf-8',{fatal:true});
        for await(const chunk of unzip){total+=chunk.length;if(total>2*1024*1024*1024)throw new Error('Restore archive exceeds reviewed size.');pending+=text.decode(chunk,{stream:true});
            while(pending.includes('\n')){const index=pending.indexOf('\n');if(index>8*1024*1024)throw new Error('Oversized archive row.');const line=pending.slice(0,index);pending=pending.slice(index+1);yield JSON.parse(line);}
            if(pending.length>8*1024*1024)throw new Error('Oversized archive row.');
        }
        pending+=text.decode();if(pending)throw new Error('Truncated archive row.');
        await Promise.all([feeder,decoder,complete]);
    } finally {child.kill();}
}
export async function validateRecords(records) {
    let header;let manifest;let tableIndex=0;const observed=tables.map(table=>({table,count:0,digest:createHash('sha256')}));
    for await(const record of records){
        if(manifest)throw new Error('Unexpected data after archive manifest.');
        if(!header){if(record.type!=='header' || record.format!==format || JSON.stringify(record.tables)!==JSON.stringify(tables) || record.catalogHash!==hash(JSON.stringify(record.catalog)) || !Array.isArray(record.migrations) || !record.migrations.length || !Number.isFinite(Date.parse(record.snapshotAt)))throw new Error('Invalid archive header.');header=record;
            for(const migration of header.migrations)if(!/^\d+[^/\\]*\.sql$/.test(migration.name) || hash(migration.sql)!==migration.sha256)throw new Error('Migration checksum mismatch.');
            continue;
        }
        if(record.type==='manifest'){manifest=record;continue;}
        const index=tables.indexOf(record.table);
        if(record.type!=='row' || index<0 || index<tableIndex || !record.row || typeof record.row!=='object' || Array.isArray(record.row))throw new Error('Invalid archive table/row order.');tableIndex=index;
        if(record.table==='auth.users')for(const [key,value]of Object.entries(clearedAuth))if(record.row[key]!==value)throw new Error('Archive contains Auth action state.');
        if(record.table==='app_private.attempts' && record.row.status!=='completed' && Date.parse(record.row.expires_at)<=Date.parse(header.snapshotAt))throw new Error('Archive contains an expired unfinished attempt.');
        const columns=header.columns.filter(c=>`${c.table_schema}.${c.table_name}`===record.table).map(c=>c.column_name);
        if(Object.keys(record.row).some(k=>!columns.includes(k)))throw new Error('Unexpected archive column.');
        observed[index].count++;observed[index].digest.update(JSON.stringify(record)+'\n');
    }
    const summary=observed.map(({table,count,digest})=>({table,count,sha256:digest.digest('hex')}));
    if(!header || !manifest || manifest.format!==format || manifest.snapshotAt!==header.snapshotAt || manifest.headerHash!==hash(JSON.stringify(header)) || JSON.stringify(summary)!==JSON.stringify(manifest.tables))throw new Error('Archive counts/hash/manifest mismatch.');
    return {header,manifest};
}
export async function verifyArchive(filename,identity,expectedHash) {
    if(!/^[0-9a-f]{64}$/.test(expectedHash??''))throw new Error('Expected archive hash from a trusted upload receipt is required.');
    const digest=createHash('sha256');for await(const chunk of createReadStream(filename))digest.update(chunk);
    if(digest.digest('hex')!==expectedHash)throw new Error('Encrypted archive digest mismatch.');
    return validateRecords(archiveRecords(filename,identity));
}
export async function verifyRestoredData(db) {
    const checks=[
        "select count(*)::int n from app_private.quiz_versions where not app_private.valid_questions(questions,true) or question_count<>jsonb_array_length(questions) or content_hash<>app_private.digest('content',app_private.content_payload(questions))",
        `select count(*)::int n from app_private.attempts a where status='completed' and (total_count<>(select question_count from app_private.quiz_versions where id=a.quiz_version_id) or total_count<>(select count(*) from app_private.attempt_answers where attempt_id=a.id) or correct_count<>(select count(*) from app_private.attempt_answers where attempt_id=a.id and is_correct) or unanswered_count<>(select count(*) from app_private.attempt_answers where attempt_id=a.id and selected_option_index is null))`,
        `select count(*)::int n from app_private.attempt_answers a join app_private.attempts t on t.id=a.attempt_id join app_private.quiz_versions v on v.id=t.quiz_version_id left join lateral (select q from jsonb_array_elements(v.questions) q where q->>'id'=a.question_id::text) q on true where q.q is null or (a.selected_option_index is not null and a.selected_option_index>=jsonb_array_length(q.q->'options')) or ((t.status='completed' or a.checked_at is not null) and a.is_correct is distinct from coalesce(a.selected_option_index=(q.q->>'correctAnswerIndex')::int,false))`,
        "select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and c.relkind='r' and (not c.relrowsecurity or not c.relforcerowsecurity)",
        "select count(*)::int n from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='app_private' and not t.tgisinternal and t.tgenabled<>'O'",
        "select count(*)::int n from app_private.profiles p left join auth.users u on u.id=p.user_id where u.id is null or p.registered_at<>u.created_at or p.verified_at is distinct from u.email_confirmed_at",
    ];
    for(const query of checks)if((await db.query(query)).rows[0].n!==0)throw new Error('Restored integrity/security check failed.');
    await db.query('set constraints all immediate');
}
export async function replayTombstones(db,records) {
    for(const {tombstone:t,receipt}of records){
        if(!t || t.version!==1 || !['account','quiz'].includes(t.kind) || !/^[0-9a-f-]{36}$/.test(t.requestId) || !/^[0-9a-f-]{36}$/.test(t.subjectId) || !Number.isFinite(Date.parse(t.requestedAt)) || !/^github-v1:[0-9]{1,20}:[0-9a-f]{64}$/.test(receipt??''))throw new Error('Unverified restore tombstone.');
        const owner=t.kind==='account'?t.subjectId:(await db.query('select owner_id from app_private.quizzes where id=$1',[t.subjectId])).rows[0]?.owner_id;
        if(!owner)continue;
        if(t.kind==='account')await db.query("update app_private.profiles set status='deleting' where user_id=$1",[owner]);
        else await db.query("update app_private.quizzes set status='deleting' where id=$1",[t.subjectId]);
        await db.query(`insert into app_private.deletion_ledger(id,subject_id,kind,owner_id,request_key,payload_hash,deleted_at,journal_receipt,journal_confirmed_at) values($1,$2,$3,$4,$1,app_private.digest('request',jsonb_build_object('restoreRequestId',$1::uuid)),$5,$6,now()) on conflict do nothing`,[t.requestId,t.subjectId,t.kind,owner,t.requestedAt,receipt]);
        await db.query(`insert into app_private.maintenance_jobs(kind,subject_id,deletion_id,step) select $1,$2,id,1 from app_private.deletion_ledger where id=$3 on conflict(kind,subject_id) do nothing`,[t.kind==='account'?'account_purge':'quiz_purge',t.subjectId,t.requestId]);
    }
}
// Low-level transactional loader. Caller must verify the encrypted archive and
// independent journal before calling; never run against a live application DB.
export async function restoreRows(db,records,verified,{journal=[],allowPartial=false}={}) {
    if(verified.header.partial && !allowPartial)throw new Error('Partial fixture export cannot restore a project.');
    if(JSON.stringify(await columnSignature(db))!==JSON.stringify(verified.header.columns))throw new Error('Managed Auth/application schema compatibility mismatch.');
    if(hash(JSON.stringify(await securityCatalog(db)))!==verified.header.catalogHash)throw new Error('Role/RLS/function/trigger baseline mismatch.');
    const applied=(await db.query('select name,sha256 from quizforge_migrations.history order by name')).rows;
    if(JSON.stringify(applied)!==JSON.stringify(verified.header.migrations.map(({name,sha256})=>({name,sha256}))))throw new Error('Target migration baseline mismatch.');
    if((await db.query('select count(*)::int n from auth.users')).rows[0].n)throw new Error('Restore target contains Auth users.');
    for(const table of tables.filter(t=>t.startsWith('app_private.'))){const where=table==='app_private.maintenance_jobs'?" where kind<>'retention'":'';if((await db.query(`select count(*)::int n from ${table}${where}`)).rows[0].n)throw new Error('Restore target contains application data.');}
    await db.query("delete from app_private.maintenance_jobs where kind='retention';set constraints all deferred");
    const appTables=tables.filter(t=>t.startsWith('app_private.'));
    for(const table of appTables)await db.query(`alter table ${table} disable trigger user`);
    let first=true;let finalManifest;const restored=tables.map(table=>({table,count:0,digest:createHash('sha256')}));
    for await(const record of records){
        if(record.type==='header'){if(hash(JSON.stringify(record))!==verified.manifest.headerHash)throw new Error('Archive changed after verification.');continue;}
        if(record.type==='manifest'){finalManifest=record;continue;}
        if(record.type!=='row' || finalManifest)throw new Error('Unexpected restore record.');
        // Auth insert fires the trusted sync trigger; replace its derived profiles
        // only before application content is loaded, all in this same transaction.
        if(first && record.table.startsWith('app_private.')){await db.query('delete from app_private.profiles');first=false;}
        if(!tables.includes(record.table))throw new Error('Unexpected restore table.');
        const counted=restored[tables.indexOf(record.table)];counted.count++;counted.digest.update(JSON.stringify(record)+'\n');
        const columns=verified.header.columns.filter(c=>`${c.table_schema}.${c.table_name}`===record.table && c.is_generated==='NEVER').map(c=>`"${c.column_name}"`);
        await db.query(`insert into ${record.table}(${columns.join(',')}) select ${columns.join(',')} from jsonb_populate_record(null::${record.table},$1::jsonb)`,[JSON.stringify(record.row)]);
    }
    const counts=restored.map(({table,count,digest})=>({table,count,sha256:digest.digest('hex')}));
    if(JSON.stringify(finalManifest)!==JSON.stringify(verified.manifest) || JSON.stringify(counts)!==JSON.stringify(verified.manifest.tables))throw new Error('Restore archive changed or is incomplete.');
    await db.query("update app_private.maintenance_jobs set state='pending',lease_token=null,lease_until=null,next_attempt_at=now() where state='leased'");
    await db.query("update app_private.operational_status set last_success_at=null,last_failure_at=null,failure_count=0,updated_at=now()");
    await replayTombstones(db,journal);
    // Deferred FK events must be checked/drained before ALTER TABLE can
    // re-enable application triggers. Keep constraint enforcement enabled.
    await db.query('set constraints all immediate');
    for(const table of appTables)await db.query(`alter table ${table} enable trigger user`);
    await verifyRestoredData(db);
}
async function main(){
    const [filename]=process.argv.slice(2);if(!filename?.endsWith('.age'))throw new Error('Specify the encrypted archive.');
    const verified=await verifyArchive(filename,process.env.BACKUP_AGE_IDENTITY,process.env.BACKUP_EXPECTED_SHA256);
    // Deliberately inspection-only until the independent journal coverage and
    // clean target are selected by the operator. No accidental live restore.
    console.log(JSON.stringify({verified:true,format:verified.header.format,snapshotAt:verified.header.snapshotAt,postgresVersion:verified.header.postgresVersion,migrations:verified.header.migrations.length,counts:verified.manifest.tables.map(({table,count})=>({table,count})),restoreApplied:false}));
}
if(process.argv[1] && fileURLToPath(import.meta.url)===path.resolve(process.argv[1]))main().catch(()=>{console.error('Archive verification failed. Restore remains closed; private details withheld.');process.exitCode=1;});
