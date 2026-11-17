import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { connect } from '../../scripts/database.mjs';
import { admin, createFixtures, removeFixtures } from '../../scripts/fixtures.mjs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localJournal } from '../../src/features/operations/server/journal';
import { maintenanceBatch } from '../../src/features/operations/server/maintenance';
import { createClient } from '@supabase/supabase-js';
import { rpcError } from '../../src/lib/db/errors';
type DB = Awaited<ReturnType<typeof connect>>;
let db: DB; let users: Awaited<ReturnType<typeof createFixtures>> = [];
const removed = new Set<string>();
async function rpc(name: string, input: object, c = db) { return (await c.query(`select public.${name}($1::jsonb) value`, [JSON.stringify(input)])).rows[0].value; }
async function claims(c = db, owner = users[0].id) { await c.query('set local role authenticated'); await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: owner, role: 'authenticated' })]); }
async function transaction(body: () => Promise<void>) { await db.query('begin'); try { await claims(); await body(); } finally { await db.query('rollback'); } }
async function seed(n = 1, collectionId?: string) {
    collectionId ??= (await rpc('quizforge_collections', { operation: 'create', key: randomUUID(), name: 'M4' })).data.id;
    const key = randomUUID(); const document = { schemaVersion: 1, questions: Array.from({ length: n }, () => ({ text: 'Q', options: ['A','B'], correctAnswerIndex: 0 })) };
    const input = { operation: 'create', title: 'M4 quiz', collectionId, key, document };
    return { ...(await rpc('quizforge_quizzes', input)).data, createInput: input, collectionId };
}
async function complete(q: { id: string; versionId: string }, c = db) {
    const a = await rpc('quizforge_attempts', { operation: 'start', id: q.id, expectedVersionId: q.versionId, key: randomUUID(), mode: 'exam' }, c);
    await rpc('quizforge_attempts', { operation: 'submit', id: a.data.id, confirmUnanswered: true, answers: a.data.questions.map((x: { id: string }, i: number) => ({ questionId: x.id, selectedOptionIndex: i ? null : 0 })) }, c);
    return a;
}
async function rejected(name: string, input: object, code: string) { await db.query('savepoint rejected'); try { await expect(rpc(name,input)).rejects.toMatchObject({ code }); } finally { await db.query('rollback to savepoint rejected'); } }
async function claim(c = db) { const found=await c.query('select j.id from app_private.maintenance_jobs j join app_private.deletion_ledger d on d.id=j.deletion_id where d.owner_id=$1 order by j.created_at desc,j.id desc limit 1',[users[0].id]); if (!found.rowCount) return null; return (await rpc('quizforge_maintenance',{operation:'claim',jobId:found.rows[0].id},c)).data; }
async function step(j: { id: string; lease: string }, operation: string, extra = {}, c = db) { return rpc('quizforge_maintenance', { operation, id: j.id, lease: j.lease, ...extra }, c); }
async function clean(owner: string) {
    await db.query('begin');try {
        await db.query('delete from app_private.attempt_answers where owner_id=$1',[owner]);await db.query('delete from app_private.attempts where owner_id=$1',[owner]);
        await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=$1",[owner]);await db.query('delete from app_private.quiz_versions where owner_id=$1',[owner]);await db.query('delete from app_private.quizzes where owner_id=$1',[owner]);await db.query('delete from app_private.collections where owner_id=$1',[owner]);
        await db.query('delete from app_private.activity_events where owner_id=$1',[owner]);await db.query('delete from app_private.request_deduplication where owner_id=$1',[owner]);await db.query('delete from app_private.rate_limit_buckets where subject=$1',[owner]);await db.query('delete from app_private.recovery_sessions where owner_id=$1',[owner]);
        await db.query('delete from app_private.maintenance_jobs where deletion_id in(select id from app_private.deletion_ledger where owner_id=$1)',[owner]);await db.query('delete from app_private.deletion_ledger where owner_id=$1',[owner]);await db.query('commit');
    } catch(error) {await db.query('rollback');throw error;}
}
describe('M4 exact progress and deletion lifecycle', () => {
    beforeAll(async () => { db = await connect(); users = await createFixtures(); });
    afterAll(async () => { if (db) { for (const user of users) await clean(user.id); await removeFixtures(db,users.filter(u=>!removed.has(u.id))); await db.end(); } });
    it('computes exact means, null/zero coverage and stable completed pages; moves and edits preserve distinct coverage', () => transaction(async () => {
        expect((await rpc('quizforge_progress', { operation: 'summary' })).data).toMatchObject({ quizCount: 0, completedAttempts: 0, averageScore: null });
        const a = await seed(); const b = await seed(9,a.collectionId);
        expect((await rpc('quizforge_progress', { operation: 'coverage', collectionId: a.collectionId })).data[0]).toMatchObject({ quizCount: 2, attemptedCount: 0, coverage: 0 });
        await complete(a); await complete(b);
        const summary = (await rpc('quizforge_progress', { operation: 'summary' })).data;
        expect(summary.completedAttempts).toBe(2); expect(summary.averageScore).toBeCloseTo(55.5555555);
        const page = await rpc('quizforge_progress', { operation: 'recent', limit: 1 }); expect(page.data).toHaveLength(1); expect(JSON.stringify(page)).not.toMatch(/questions|correctAnswerIndex|explanation/);
        const next = await rpc('quizforge_progress', { operation: 'recent', limit: 1, cursor: page.pageInfo.nextCursor }); expect(next.data).toHaveLength(1); expect(next.data[0].id).not.toBe(page.data[0].id); expect(next.pageInfo.nextCursor).toBeNull();
        const destination = (await rpc('quizforge_collections', { operation: 'create', key: randomUUID(), name: 'Empty' })).data;
        expect((await rpc('quizforge_progress', { operation: 'coverage', collectionId: destination.id })).data[0].coverage).toBeNull();
        await rpc('quizforge_quizzes', { operation: 'patch', id: a.id, key: randomUUID(), expectedRevision: 1, collectionId: destination.id });
        await complete(a);
        expect((await rpc('quizforge_progress', { operation: 'coverage', collectionId: destination.id })).data[0]).toMatchObject({ quizCount: 1, attemptedCount: 1, coverage: 100 });
        expect((await rpc('quizforge_progress', { operation: 'coverage', collectionId: b.collectionId })).data[0]).toMatchObject({ quizCount: 1, attemptedCount: 1, coverage: 100 });
        await claims(db,users[1].id); expect((await rpc('quizforge_progress', { operation: 'summary' })).data.completedAttempts).toBe(0); await rejected('quizforge_progress',{ operation: 'coverage', collectionId: a.collectionId },'PT404');
    }));
    it('immediately gates deletion, replays only identical intent and journal-gates a bounded FK-safe purge', () => transaction(async () => {
        const q = await seed(); const a = await complete(q); const startKey=randomUUID();const unfinished = await rpc('quizforge_attempts',{ operation: 'start', id:q.id,expectedVersionId:q.versionId,key:startKey,mode:'practice' });
        const input = { operation: 'delete', id: q.id, expectedRevision: 1, key: randomUUID(), confirm: true };
        await rejected('quizforge_deletions',{...input, confirm:false},'PT422'); await rejected('quizforge_deletions',{...input,expectedRevision:2},'PT409');
        const requested = await rpc('quizforge_deletions',input); expect(requested.data.state).toBe('pending');
        expect((await rpc('quizforge_deletions',input)).data.id).toBe(requested.data.id); await rejected('quizforge_deletions',{...input,expectedRevision:2},'PT409');
        await rejected('quizforge_attempts',{operation:'results',id:a.data.id},'PT404'); await rejected('quizforge_attempts',{operation:'check',id:unfinished.data.id,questionId:unfinished.data.questions[0].id,selectedOptionIndex:0},'PT404');
        expect((await rpc('quizforge_progress',{operation:'summary'})).data).toMatchObject({quizCount:0,completedAttempts:0,averageScore:null});
        expect(await rpc('quizforge_collections',{operation:'delete',id:q.collectionId,key:randomUUID(),expectedRevision:1})).toEqual({error:'DELETION_PENDING'});
        await rejected('quizforge_maintenance',{operation:'claim'},'42501'); await claims(db,users[1].id); await rejected('quizforge_deletions',{operation:'status',id:requested.data.id},'PT404');
        await db.query('reset role'); const j = await claim(); expect(j.id).toBe(requested.data.id);
        await rejected('quizforge_maintenance',{operation:'advance',id:j.id,lease:j.lease},'PT422');
        await step(j,'journal',{receipt:'local-v1:'+'a'.repeat(64)});
        expect(await step(j,'advance')).toEqual({state:'stale'});
        let work = await claim(); await step(work,'advance'); work = await claim(); expect(await step(work,'advance')).toMatchObject({state:'complete'});
        expect((await db.query('select id from app_private.quizzes where id=$1',[q.id])).rowCount).toBe(0);
        expect((await db.query('select id from app_private.activity_events where owner_id=$1',[users[0].id])).rowCount).toBeGreaterThan(0);
        await claims(); expect((await rpc('quizforge_deletions',input)).data.state).toBe('complete'); await rejected('quizforge_quizzes',q.createInput,'PT404');
        const other=await seed();await rejected('quizforge_attempts',{operation:'start',id:other.id,expectedVersionId:other.versionId,key:startKey,mode:'practice'},'PT404');
        expect(await rpc('quizforge_collections',{operation:'delete',id:q.collectionId,key:randomUUID(),expectedRevision:1})).toEqual({deleted:true});
    }));
    it('reclaims expired leases, fences stale workers, persists backoff and rolls back incomplete purge slices',()=>transaction(async()=>{
        const q=await seed();const intent={operation:'delete',id:q.id,key:randomUUID(),expectedRevision:1,confirm:true};const requested=await rpc('quizforge_deletions',intent);
        await db.query('reset role');const j=await claim();await db.query("update app_private.maintenance_jobs set created_at=now()-interval '5 minutes',lease_until=now()-interval '1 second' where id=$1",[j.id]);
        const reclaimed=await claim();expect(reclaimed.id).toBe(j.id);expect(reclaimed.lease).not.toBe(j.lease);expect(await step(j,'journal',{receipt:'local-v1:'+'b'.repeat(64)})).toEqual({state:'stale'});
        await step(reclaimed,'fail',{error:'JOURNAL_UNAVAILABLE'});expect(await claim()).toBeNull();const saved=(await db.query('select state,attempts,last_error,next_attempt_at>now() waiting from app_private.maintenance_jobs where id=$1',[j.id])).rows[0];expect(saved).toMatchObject({state:'failed',attempts:2,last_error:'JOURNAL_UNAVAILABLE',waiting:true});
        expect((await db.query('select journal_confirmed_at from app_private.deletion_ledger where id=(select deletion_id from app_private.maintenance_jobs where id=$1)',[j.id])).rows[0].journal_confirmed_at).toBeNull();
        await db.query('update app_private.maintenance_jobs set next_attempt_at=now() where id=$1',[j.id]);await step(await claim(),'journal',{receipt:'local-v1:'+'b'.repeat(64)});
        const work=await claim();await db.query('savepoint crash');await step(work,'advance');await db.query('rollback to savepoint crash');expect((await db.query('select id from app_private.quizzes where id=$1',[q.id])).rowCount).toBe(1);await step(work,'advance');
        await claims();expect((await rpc('quizforge_deletions',{operation:'status',id:requested.data.id})).data.state).toBe('complete');
    }));
    it('purges more than one slice without dropping referenced versions or completed history early',()=>transaction(async()=>{
        const q=await seed();await complete(q);await db.query('reset role');
        await db.query("insert into app_private.attempts(owner_id,quiz_id,quiz_version_id,mode,start_key,start_hash,title_snapshot) select $1,$2,$3,'exam',gen_random_uuid(),repeat('a',64),'Bounded' from generate_series(1,101)",[users[0].id,q.id,q.versionId]);
        await claims();const requested=await rpc('quizforge_deletions',{operation:'delete',id:q.id,key:randomUUID(),expectedRevision:1,confirm:true});await db.query('reset role');await step(await claim(),'journal',{receipt:'local-v1:'+'c'.repeat(64)});
        expect(await step(await claim(),'advance')).toMatchObject({state:'pending'});expect((await db.query('select count(*)::int n from app_private.attempts where quiz_id=$1',[q.id])).rows[0].n).toBe(2);expect((await db.query('select id from app_private.quiz_versions where quiz_id=$1',[q.id])).rowCount).toBe(1);
        expect(await step(await claim(),'advance')).toMatchObject({state:'pending'});expect(await step(await claim(),'advance')).toMatchObject({state:'complete'});expect(await step({id:requested.data.id,lease:randomUUID()},'advance')).toEqual({state:'stale'});
    }));
    it('serializes separate delete/start, delete/submit and move/delete connections without resurrection',async()=>{
        await db.query('begin');await claims();const q=await seed();const a=await rpc('quizforge_attempts',{operation:'start',id:q.id,mode:'exam',expectedVersionId:q.versionId,key:randomUUID()});await db.query('commit');
        const connections=await Promise.all([connect(),connect(),connect()]);
        try {
            const inputs=[['quizforge_deletions',{operation:'delete',id:q.id,key:randomUUID(),expectedRevision:1,confirm:true}],['quizforge_attempts',{operation:'start',id:q.id,mode:'practice',expectedVersionId:q.versionId,key:randomUUID()}],['quizforge_attempts',{operation:'submit',id:a.data.id,confirmUnanswered:true,answers:a.data.questions.map((x:{id:string})=>({questionId:x.id,selectedOptionIndex:0}))}]] as const;
            const results=await Promise.allSettled(inputs.map(async([name,input],i)=>{const c=connections[i];await c.query('begin');try {await claims(c);const value=await rpc(name,input,c);await c.query('commit');return value;}catch(error){await c.query('rollback');throw error;}}));
            expect(results[0].status).toBe('fulfilled');for(const result of results.slice(1)) if(result.status==='rejected') expect(result.reason.code).toBe('PT404');
            const jobId=(results[0] as PromiseFulfilledResult<{data:{id:string}}>).value.data.id;
            const overlap=await Promise.all(connections.slice(0,2).map(c=>rpc('quizforge_maintenance',{operation:'claim',jobId},c)));
            expect(overlap.filter(x=>x.data!==null)).toHaveLength(1);
            expect((await db.query('select status from app_private.quizzes where id=$1',[q.id])).rows[0].status).toBe('deleting');
            await db.query('begin');await claims();await rejected('quizforge_attempts',{operation:'read',id:a.data.id},'PT404');await db.query('rollback');
            // A move and delete share both collection gates and revision check.
            await db.query('begin');await claims();const other=await seed();const dest=(await rpc('quizforge_collections',{operation:'create',key:randomUUID(),name:'Destination'})).data;await db.query('commit');
            const race=await Promise.allSettled([['quizforge_quizzes',{operation:'patch',id:other.id,key:randomUUID(),expectedRevision:1,collectionId:dest.id}],['quizforge_deletions',{operation:'delete',id:other.id,key:randomUUID(),expectedRevision:1,confirm:true}]].map(async([name,input],i)=>{const c=connections[i];await c.query('begin');try{await claims(c);const value=await rpc(name as string,input as object,c);await c.query('commit');return value;}catch(error){await c.query('rollback');throw error;}}));
            expect(race.filter(x=>x.status==='fulfilled')).toHaveLength(1);for(const r of race) if(r.status==='rejected') expect(['PT404','PT409']).toContain(r.reason.code);
        } finally {await Promise.all(connections.map(c=>c.end()));await clean(users[0].id);}
    });
    it('preserves named start conflicts through actual PostgREST and the HTTP error adapter',async()=>{
        const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
        try {
            await db.query('begin');await claims();const q=await seed();await rpc('quizforge_quizzes',{operation:'version',id:q.id,key:randomUUID(),expectedRevision:1,baseVersionId:q.versionId,document:{schemaVersion:1,questions:[{text:'Changed',options:['A','B'],correctAnswerIndex:1}]}});await db.query('commit');
            const link=await admin().auth.admin.generateLink({type:'magiclink',email:users[0].email!});if(link.error)throw new Error('Synthetic sign-in link unavailable.');
            const signed=await client.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:'magiclink'});expect(signed.error).toBeNull();
            const result=await client.rpc('quizforge_attempts',{input:{operation:'start',id:q.id,mode:'exam',expectedVersionId:q.versionId,key:randomUUID()}});
            expect(result.error).toMatchObject({code:'PT409',message:'QUIZ_UPDATED'});expect(rpcError(result.error!)).toMatchObject({code:'QUIZ_UPDATED'});
        }finally{await client.auth.signOut();await clean(users[0].id);}
    });
    it('expires and cleans only eligible operational rows, preserves completed retries and pinned versions',()=>transaction(async()=>{
        const q=await seed();const done=await complete(q);const fresh=await rpc('quizforge_attempts',{operation:'start',id:q.id,mode:'practice',expectedVersionId:q.versionId,key:randomUUID()});const old=await rpc('quizforge_attempts',{operation:'start',id:q.id,mode:'exam',expectedVersionId:q.versionId,key:randomUUID()});
        await db.query('reset role');await db.query('set local session_replication_role=replica');
        await db.query("update app_private.attempts set started_at=started_at-interval '2 days',expires_at=expires_at-interval '2 days' where id=$1",[fresh.data.id]);await db.query("update app_private.attempts set started_at=started_at-interval '9 days',expires_at=expires_at-interval '9 days',completed_at=case when completed_at is null then null else completed_at-interval '9 days' end where id=any($1::uuid[])",[[old.data.id,done.data.id]]);await db.query('set local session_replication_role=origin');
        await db.query("insert into app_private.activity_events(owner_id,event_name,operation_id,occurred_at) values($1,'import_started',$2,now()-interval '91 days')",[users[0].id,randomUUID()]);
        await db.query("insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome,expires_at) values($1,'edit',$2,$3,repeat('a',64),'{}',now()-interval '1 hour')",[users[0].id,q.id,randomUUID()]);
        await db.query("insert into app_private.email_outbox(event_id,payload_digest,action,subject_id,ciphertext,key_id,nonce,auth_tag,created_at,expires_at) values($1,repeat('a',64),'recovery',$2,decode('abcd','hex'),'test',decode(repeat('00',12),'hex'),decode(repeat('00',16),'hex'),now()-interval '2 hours',now()-interval '1 hour')",[randomUUID(),users[0].id]);
        const oldMail=randomUUID(),recovery=randomUUID();
        await db.query("insert into app_private.email_outbox(id,event_id,payload_digest,action,subject_id,state,created_at,updated_at,expires_at) values($1,$2,repeat('a',64),'recovery',$3,'cancelled',now()-interval '9 days',now()-interval '8 days',now()-interval '8 days')",[oldMail,randomUUID(),users[0].id]);
        await db.query("insert into app_private.rate_limit_buckets(subject,action,window_start,hits,expires_at) values($1,'old-fixture',now()-interval '49 hours',1,now()-interval '1 hour')",[users[0].id]);
        await db.query('insert into app_private.recovery_sessions(session_id,owner_id) values($1,$2)',[recovery,users[0].id]);
        const completedLedger=randomUUID(),failedLedger=randomUUID(),retired=randomUUID();
        for(const id of [completedLedger,failedLedger]) await db.query("insert into app_private.deletion_ledger(id,subject_id,kind,owner_id,request_key,payload_hash,deleted_at,journal_receipt,journal_confirmed_at) values($1,$2,'quiz',$3,$4,repeat('a',64),now()-interval '16 days',$5,now()-interval '16 days')",[id,randomUUID(),users[0].id,randomUUID(),'local-v1:'+'d'.repeat(64)]);
        await db.query("insert into app_private.maintenance_jobs(kind,subject_id,deletion_id,state,created_at,updated_at) select 'quiz_purge',subject_id,id,case when id=$1 then 'complete' else 'failed' end,now()-interval '16 days',now()-interval '15 days' from app_private.deletion_ledger where id=any($2::uuid[])",[completedLedger,[completedLedger,failedLedger]]);
        await db.query("insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome,expires_at) select owner_id,'attempt-retired',subject_id,$2,repeat('a',64),'{}',now()-interval '1 day' from app_private.deletion_ledger where id=$1",[completedLedger,retired]);
        await db.query('set local role quizforge_operator');await db.query('select app_private.retention_slice()');await db.query('reset role');
        expect((await db.query('select status from app_private.attempts where id=$1',[fresh.data.id])).rows[0].status).toBe('expired');expect((await db.query('select id from app_private.attempts where id=$1',[old.data.id])).rowCount).toBe(0);expect((await db.query('select id from app_private.quiz_versions where id=$1',[q.versionId])).rowCount).toBe(1);
        expect((await db.query("select state,ciphertext from app_private.email_outbox where subject_id=$1",[users[0].id])).rows[0]).toMatchObject({state:'expired',ciphertext:null});expect((await db.query("select id from app_private.activity_events where owner_id=$1 and occurred_at<now()-interval '90 days'",[users[0].id])).rowCount).toBe(0);
        expect((await db.query('select id from app_private.email_outbox where id=$1',[oldMail])).rowCount).toBe(0);expect((await db.query('select session_id from app_private.recovery_sessions where session_id=$1',[recovery])).rowCount).toBe(0);expect((await db.query("select subject from app_private.rate_limit_buckets where subject=$1 and action='old-fixture'",[users[0].id])).rowCount).toBe(0);
        expect((await db.query('select id from app_private.deletion_ledger where id=$1',[completedLedger])).rowCount).toBe(0);expect((await db.query('select id from app_private.deletion_ledger where id=$1',[failedLedger])).rowCount).toBe(1);expect((await db.query('select key from app_private.request_deduplication where key=$1',[retired])).rowCount).toBe(1);
        await db.query('set local role quizforge_operator');await db.query('select app_private.retention_slice()');await db.query('reset role');expect((await db.query('select key from app_private.request_deduplication where key=$1',[retired])).rowCount).toBe(0);
        await claims();const replay=await rpc('quizforge_attempts',{operation:'submit',id:done.data.id,confirmUnanswered:true,answers:done.data.questions.map((x:{id:string})=>({questionId:x.id,selectedOptionIndex:0}))});expect(replay.data.correctCount).toBe(1);expect((await rpc('quizforge_quizzes',q.createInput)).data.id).toBe(q.id);
    }));
    it('reports matured Dhaka cohorts with matched session/attempt IDs, unverified signups and distinct users',()=>transaction(async()=>{
        await db.query('reset role');const registration='2026-09-20T18:01:00Z';await db.query('update app_private.profiles set registered_at=$1 where user_id=any($2::uuid[])',[registration,users.map(u=>u.id)]);
        const session=randomUUID(),other=randomUUID(),attempt=randomUUID(),bAttempt=randomUUID();
        for(const [owner,event,id,at,importId] of [
            [users[0].id,'import_started',session,'2026-09-21T20:00Z',session],[users[0].id,'quiz_saved',randomUUID(),'2026-09-21T20:01Z',session],[users[0].id,'attempt_started',attempt,'2026-09-22T20:00Z',null],[users[0].id,'attempt_completed',attempt,'2026-09-22T20:01Z',null],
            [users[0].id,'attempt_completed',randomUUID(),'2026-09-30T20:01Z',null],[users[0].id,'attempt_completed',randomUUID(),'2026-10-12T20:01Z',null],
            [users[1].id,'import_started',other,'2026-09-23T20:00Z',other],[users[1].id,'quiz_saved',randomUUID(),'2026-09-28T20:01Z',null],[users[1].id,'attempt_started',bAttempt,'2026-09-23T20:00Z',null],[users[1].id,'attempt_completed',bAttempt,'2026-09-23T20:01Z',null],[users[1].id,'attempt_started',randomUUID(),'2026-09-24T20:00Z',null],
        ]) await db.query('insert into app_private.activity_events(owner_id,event_name,operation_id,occurred_at,import_session_id) values($1,$2,$3,$4,$5) on conflict do nothing',[owner,event,id,at,importId]);
        await db.query('set local role service_role');const report=await rpc('quizforge_measurement',{week:'2026-09-21',asOf:'2026-11-02T00:00Z'});
        expect(report).toMatchObject({timezone:'Asia/Dhaka',partialWeek:false,weeklyActiveCompleters:2,activation:{eligible:3,activated:1,immature:0},week4Return:{eligible:1,returned:1},repeatPractice:{eligible:1,repeated:1},importCompletion:{learners:2,savedLearners:1},attemptCompletion:{starts:3,completed:2,stillOpen:0,matureStarts:3,matureCompleted:2}});
        expect(JSON.stringify(report)).not.toContain(users[0].id);await claims();await rejected('quizforge_measurement',{week:'2026-09-21'},'42501');
    }));
    it('retries journal and Auth failures through real external identity removal without repairing a deleted profile',async()=>{
        const owner=users[1].id;const directory=await mkdtemp(path.join(tmpdir(),'quizforge-lifecycle-'));const envKeys=['DELETION_JOURNAL_ADAPTER','DELETION_JOURNAL_DIRECTORY','JOURNAL_KEY_ID','JOURNAL_ENCRYPTION_KEY'];const previous=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
        try {
            await db.query('begin');await claims(db,owner);await seed();await db.query('commit');
            const request={ownerId:owner,key:randomUUID(),confirm:true};await db.query('begin');await claims(db,owner);await rejected('quizforge_account_delete',request,'42501');await db.query('rollback');
            const requested=await rpc('quizforge_account_delete',request);const jobId=requested.data.id;
            expect((await rpc('quizforge_account_delete',request)).data.id).toBe(jobId);
            await db.query('begin');await claims(db,owner);await rejected('quizforge_progress',{operation:'summary'},'PT403');await db.query('rollback');
            const failed=await maintenanceBatch(()=>{throw new Error('Synthetic unavailable journal');},jobId);expect(failed.failed).toBe(1);expect((await db.query('select journal_confirmed_at from app_private.deletion_ledger where subject_id=$1',[owner])).rows[0].journal_confirmed_at).toBeNull();
            Object.assign(process.env,{DELETION_JOURNAL_ADAPTER:'local',DELETION_JOURNAL_DIRECTORY:directory,JOURNAL_KEY_ID:'test-v1',JOURNAL_ENCRYPTION_KEY:Buffer.alloc(32,5).toString('base64')});
            await db.query('update app_private.maintenance_jobs set next_attempt_at=now() where id=$1',[jobId]);
            // Journal and DB steps via real state transactions; pause before Auth.
            let j=(await rpc('quizforge_maintenance',{operation:'claim',jobId})).data;await step(j,'journal',await localJournal().persist(j.tombstone));
            for(let i=0;i<10;i++) {j=(await rpc('quizforge_maintenance',{operation:'claim',jobId})).data;if(j.step===2) break;await step(j,'advance');}
            expect(j.step).toBe(2);await step(j,'fail',{error:'AUTH_UNAVAILABLE'});expect((await admin().auth.admin.getUserById(owner)).data.user?.id).toBe(owner);
            await db.query('begin');await claims(db,owner);await rejected('quizforge_progress',{operation:'summary'},'PT403');await db.query('rollback');expect((await db.query('select user_id from app_private.profiles where user_id=$1',[owner])).rowCount).toBe(0);
            const lateMail=await rpc('quizforge_mail',{operation:'enqueue',subjectId:owner});expect(lateMail).toEqual({state:'cancelled'});
            await db.query('update app_private.maintenance_jobs set next_attempt_at=now() where id=$1',[jobId]);expect((await maintenanceBatch(localJournal,jobId)).failed).toBe(0);
            const probe=await admin().auth.admin.getUserById(owner);expect(probe.error?.status).toBe(404);removed.add(owner);expect((await db.query('select state from app_private.maintenance_jobs where id=$1',[jobId])).rows[0].state).toBe('complete');
            expect((await db.query('select * from app_private.activity_events where owner_id=$1',[owner])).rowCount).toBe(0);
        } finally {for(const key of envKeys) {if(previous[key]===undefined) delete process.env[key];else process.env[key]=previous[key];}if(path.dirname(path.resolve(directory))!==path.resolve(tmpdir()) || !path.basename(directory).startsWith('quizforge-lifecycle-')) throw new Error('Unexpected temporary journal path.');await rm(directory,{recursive:true,force:true});await clean(owner);}
    });
});
