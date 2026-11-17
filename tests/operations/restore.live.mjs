import {it} from 'vitest';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {connect} from '../../scripts/database.mjs';
import {admin} from '../../scripts/fixtures.mjs';
import {learner,call} from '../../scripts/operations/restore-fixture.mjs';
import {restoreTarget,requireCleanTarget,migrateArchive} from '../../scripts/operations/restore-target.mjs';
import {verifyArchive,archiveRecords,restoreRows,verifyRestoredData} from '../../scripts/operations/restore.mjs';
import {githubJournal} from '../../src/features/operations/server/github-journal';
import {maintenanceBatch} from '../../src/features/operations/server/maintenance';
const statefile='.local/restore-fixture.json';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function durable(journal,tombstone){
    try{return await journal.persist(tombstone);}catch(error){if(error.message!=='Journal artifact pending verification.')throw error;}
    // Dispatch once. Subsequent probes read storage before asking the adapter
    // to authenticate the actual immutable archive bytes.
    for(let i=0;i<18;i++){
        await wait(12000);
        const r=await fetch(`https://api.github.com/repos/Shown246/QuizForge/actions/artifacts?name=journal-v1-${tombstone.requestId}&per_page=100`,{headers:{Authorization:`Bearer ${process.env.JOURNAL_GITHUB_TOKEN}`,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(5000)});
        if(!r.ok)throw new Error('Journal inventory unavailable.');
        if((await r.json()).artifacts.some(a=>a.name===`journal-v1-${tombstone.requestId}` && !a.expired))return journal.persist(tombstone);
    }
    throw new Error('Journal receipt not verified in bounded drill.');
}
async function purge(db,id){
    for(let i=0;i<10;i++){
        await maintenanceBatch(()=>githubJournal(),id);
        const row=(await db.query('select state,next_attempt_at from app_private.maintenance_jobs where id=$1',[id])).rows[0];
        if(row?.state==='complete')return;
        if(row?.state==='failed')throw new Error('Controlled purge failed; persisted job retained for inspection.');
        await wait(500);
    }
    throw new Error('Controlled purge incomplete.');
}
it.skipIf(!process.env.LIVE_RESTORE_STAGE)('performs the explicitly selected real deletion-aware restore stage',{timeout:480000},async()=>{
    const state=JSON.parse(await readFile(statefile,'utf8'));
    const proof=JSON.parse(await readFile('.local/backup-restore-drill-proof.json','utf8'));
    const identity=JSON.parse(await readFile('.local/key-custody.json','utf8')).backupIdentity;
    const verified=await verifyArchive(proof.filename,identity,proof.sha256);
    if(verified.header.partial || verified.header.projectRef!==state.projectRef || state.users.length!==3 || Date.parse(verified.header.snapshotAt)<Date.parse(state.seededAt))throw new Error('Controlled fixture snapshot mismatch.');
    const target=await restoreTarget(state.projectRef,process.env.RESTORE_EXPECTED_REF);
    const journal=githubJournal();const historical=state.users.find(u=>u.label==='historical');const other=state.users.find(u=>u.label==='other-owner');const removed=state.users.find(u=>u.label==='deleted-account');
    const save=()=>writeFile(statefile,JSON.stringify(state,null,2)+'\n',{mode:0o600});
    if(process.env.LIVE_RESTORE_STAGE==='delete'){
        if(!['seeded','deleting','journaled','deleted'].includes(state.phase))throw new Error('Unexpected fixture stage.');
        const db=await connect();
        try{
            // The archive must contain the exact history and subjects we will
            // subsequently delete, rather than only a count of unrelated rows.
            const found=new Set();for await(const r of archiveRecords(proof.filename,identity))if(r.type==='row' && (r.row.id===historical.deletedQuiz.id || r.row.id===removed.id || r.row.id===historical.first.id))found.add(r.row.id);
            assert.equal(found.size,3);
            state.phase='deleting';state.deleteKeys??={quiz:randomUUID(),account:randomUUID()};await save();
            const {client}=await learner(historical);
            const quiz=(await call(client,'quizforge_deletions',{operation:'delete',id:historical.deletedQuiz.id,expectedRevision:historical.deletedQuiz.revision,key:state.deleteKeys.quiz,confirm:true})).data;
            const account=(await call(admin(),'quizforge_account_delete',{ownerId:removed.id,key:state.deleteKeys.account,confirm:true})).data;
            state.jobs=[quiz.id,account.id];await save();
            const rows=(await db.query("select j.id job_id,jsonb_build_object('version',1,'requestId',d.id,'kind',d.kind,'subjectId',d.subject_id,'requestedAt',d.deleted_at) tombstone from app_private.maintenance_jobs j join app_private.deletion_ledger d on d.id=j.deletion_id where j.id=any($1::uuid[]) order by d.kind",[state.jobs])).rows;
            if(rows.length!==2 || rows.some(r=>Date.parse(r.tombstone.requestedAt)<=Date.parse(verified.header.snapshotAt)))throw new Error('Newer controlled deletion set incomplete.');
            state.journal=[];for(const row of rows){const receipt=await durable(journal,row.tombstone);state.journal.push({jobId:row.job_id,tombstone:row.tombstone,...receipt});await save();}
            state.phase='journaled';await save();
            for(const id of state.jobs)await purge(db,id);
            const probe=await admin().auth.admin.getUserById(removed.id);assert.equal(probe.error?.status,404);
            assert.equal((await db.query('select count(*)::int n from app_private.quizzes where id=$1',[historical.deletedQuiz.id])).rows[0].n,0);
            historical.afterDeleteSummary=(await call(client,'quizforge_progress',{operation:'summary'})).data;
            state.phase='deleted';state.replayCutoff=new Date().toISOString();await save();
            console.log(JSON.stringify({stage:'delete',newerTombstones:2,privateReceiptsVerified:true,sourcePurgeComplete:true}));
        }finally{await db.end();}
        return;
    }
    if(state.phase!=='deleted' || state.journal?.length!==2)throw new Error('Independent controlled deletion proof required before restore.');
    for(const item of state.journal){const receipt=await journal.persist(item.tombstone);assert.equal(receipt.receipt,item.receipt);}
    const started=Date.now();const db=await target.connect();
    const original={url:process.env.NEXT_PUBLIC_SUPABASE_URL,key:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,admin:process.env.SUPABASE_ADMIN_KEY};
    let committed=false;
    try{
        await db.query('begin');
        try{
            await db.query("select pg_advisory_xact_lock(hashtextextended('quizforge:restore-drill',0));set local statement_timeout='60s'");
            await requireCleanTarget(db);await migrateArchive(db,verified);
            await restoreRows(db,archiveRecords(proof.filename,identity),verified,{journal:state.journal});
            // Data becomes visible only after both newer intent records are
            // replayed and the complete archive passes its second validation.
            await db.query('commit');committed=true;
        }catch(error){await db.query('rollback');throw error;}
        process.env.NEXT_PUBLIC_SUPABASE_URL=target.url;process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=target.publishableKey;process.env.SUPABASE_ADMIN_KEY=target.adminKey;
        const a=await learner(historical,target.url,target.publishableKey);const b=await learner(other,target.url,target.publishableKey);
        const review=(await call(a.client,'quizforge_attempts',{operation:'results',id:historical.first.id})).data;
        assert.deepEqual(review,historical.first.review);
        assert.deepEqual((await call(a.client,'quizforge_attempts',{operation:'results',id:historical.second.id})).data,historical.second.review);
        assert.deepEqual((await call(a.client,'quizforge_progress',{operation:'summary'})).data,historical.afterDeleteSummary);
        assert.deepEqual((await call(b.client,'quizforge_progress',{operation:'summary'})).data,other.summary);
        for(const [client,id]of [[a.client,other.first.id],[b.client,historical.first.id],[a.client,historical.deletedAttempt.id]]){
            const r=await client.rpc('quizforge_attempts',{input:{operation:'results',id}});assert.equal(r.error?.code,'PT404');
        }
        const direct=await a.client.schema('app_private').from('quizzes').select('id');assert.ok(direct.error);
        const deleted=createClient(target.url,target.publishableKey,{auth:{persistSession:false,autoRefreshToken:false}});
        const signed=await deleted.auth.signInWithPassword({email:removed.email,password:removed.password});assert.equal(signed.error,null);
        const blocked=await deleted.rpc('quizforge_account');assert.ok(blocked.error || blocked.data?.status==='deleting');
        const old=await fetch(`${target.url}/rest/v1/rpc/quizforge_account`,{method:'POST',headers:{apikey:target.publishableKey,Authorization:`Bearer ${historical.oldAccessToken}`,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(10000)});assert.equal(old.status,401);
        // Test fresh Auth recovery without outbound email. Delivered Gmail
        // recovery remains explicitly deferred by the owner.
        const manager=createClient(target.url,target.adminKey,{auth:{persistSession:false,autoRefreshToken:false}});
        const link=await manager.auth.admin.generateLink({type:'recovery',email:historical.email});if(link.error)throw new Error('Fresh target recovery link unavailable.');
        const recovered=createClient(target.url,target.publishableKey,{auth:{persistSession:false,autoRefreshToken:false}});
        const verifiedRecovery=await recovered.auth.verifyOtp({token_hash:link.data.properties.hashed_token,type:'recovery'});assert.equal(verifiedRecovery.error,null);assert.equal(verifiedRecovery.data.user?.id,historical.id);
        const password=randomUUID()+'aA1!';assert.equal((await recovered.auth.updateUser({password})).error,null);
        historical.restorePassword=password;await save();await recovered.auth.signOut();
        const fresh=await learner({...historical,password},target.url,target.publishableKey);assert.equal((await call(fresh.client,'quizforge_attempts',{operation:'results',id:historical.first.id})).data.correctCount,2);
        for(const item of state.journal){const id=(await db.query('select id from app_private.maintenance_jobs where deletion_id=$1',[item.tombstone.requestId])).rows[0]?.id;if(!id)throw new Error('Replay purge job missing.');await purge(db,id);}
        assert.equal((await manager.auth.admin.getUserById(removed.id)).error?.status,404);
        assert.equal((await db.query('select count(*)::int n from app_private.quizzes where id=$1',[historical.deletedQuiz.id])).rows[0].n,0);
        await db.query('begin');await verifyRestoredData(db);await db.query('rollback');
        const proofResult={verifiedAt:new Date().toISOString(),targetRef:target.ref,sourceRef:state.projectRef,snapshotAt:verified.header.snapshotAt,replayCutoff:state.replayCutoff,elapsedSeconds:(Date.now()-started)/1000,encryptedBytes:proof.encryptedBytes,migrations:verified.header.migrations.length,syntheticOwners:3,newerTombstones:2,originalIds:true,pinnedReviews:true,exactProgress:true,ownerIsolation:true,oldSessionRejected:true,freshSignIn:true,freshAuthRecovery:true,emailDelivered:false,purgesComplete:true,globalJournalCoverageProven:false,trafficSwitched:false};
        await writeFile('.local/restore-proof.json',JSON.stringify(proofResult,null,2)+'\n',{mode:0o600});
        console.log(JSON.stringify(proofResult));
    }catch(error){console.error(JSON.stringify({restoreCommitted:committed,errorCode:error.code??null,stage:'restore'}));throw error;}
    finally{
        process.env.NEXT_PUBLIC_SUPABASE_URL=original.url;process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=original.key;process.env.SUPABASE_ADMIN_KEY=original.admin;
        await db.end();
    }
});
