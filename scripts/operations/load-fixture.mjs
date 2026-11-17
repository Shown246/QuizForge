import {readFile,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {connect,target} from '../database.mjs';
import {admin} from '../fixtures.mjs';
import {verifyRestoredData} from './restore.mjs';
const [action,ref,label='representative',accountsText='100',quizzesText='20',attemptsText='10']=process.argv.slice(2);
// This is the explicitly isolated development project, never a generic target
// selected merely by changing an application URL or production credentials.
if(!['seed','cleanup'].includes(action) || ref!=='sbbkhwkbhnylhnpsriru' || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname!==`${ref}.supabase.co` || !/^[a-z][a-z0-9-]{0,30}$/.test(label))throw new Error('Explicit isolated capacity fixture required.');
target();
const accounts=Number(accountsText),quizzes=Number(quizzesText),attempts=Number(attemptsText);
if(!Number.isInteger(accounts)||accounts<2||accounts>100||!Number.isInteger(quizzes)||quizzes<1||quizzes>20||!Number.isInteger(attempts)||attempts<2||attempts>10||attempts%2)throw new Error('Invalid bounded fixture shape.');
const filename=`.local/load-${label}.json`;const manager=admin();let db;
async function save(state){await writeFile(filename,JSON.stringify(state,null,2)+'\n',{mode:0o600});}
try{
    if(action==='seed'){
        try{await readFile(filename);throw new Error('Inspect or clean the existing fixture before another seed.');}catch(error){if(error.code!=='ENOENT')throw error;}
        const state={version:1,projectRef:ref,runId:randomUUID(),shape:{accounts,quizzes,versions:2,questions:20,attempts},phase:'seeding',users:[]};await save(state);
        db=await connect();const baseline=Number((await db.query('select pg_database_size(current_database())::text bytes')).rows[0].bytes);
        if(baseline>100000000)throw new Error('Review existing capacity before adding this workload.');state.baselineDatabaseBytes=baseline;
        await db.query(await readFile(new URL('./load-seed.sql',import.meta.url),'utf8'));
        for(let i=0;i<accounts;i++){
            const email=`load-${state.runId}-${i}@example.invalid`,password=randomUUID()+'aA1!';
            const created=await manager.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{quizforge_capacity_fixture:state.runId}});
            if(created.error || !created.data.user)throw new Error('Synthetic capacity identity unavailable.');
            const user={id:created.data.user.id,email,password,seeded:false};state.users.push(user);await save(state);
            await db.query('begin');try{await db.query("set local statement_timeout='120s'");const result=await db.query('select pg_temp.load_owner($1,$2,$3) data',[user.id,quizzes,attempts]);Object.assign(user,result.rows[0].data);await db.query('commit');}catch(error){await db.query('rollback');throw error;}
            user.seeded=true;await save(state);
            const bytes=Number((await db.query('select pg_database_size(current_database())::text bytes')).rows[0].bytes);
            if(bytes>300000000)throw new Error('Capacity fixture exceeded its conservative database allocation.');
            if((i+1)%10===0)console.log(JSON.stringify({syntheticOwnersSeeded:i+1,databaseBytes:bytes}));
        }
        await db.query('begin');await verifyRestoredData(db);await db.query('rollback');
        const counts=(await db.query('select (select count(*)::int from app_private.quizzes where owner_id=any($1::uuid[])) quizzes,(select count(*)::int from app_private.quiz_versions where owner_id=any($1::uuid[])) versions,(select count(*)::int from app_private.attempts where owner_id=any($1::uuid[]) and status=\'completed\') attempts,(select count(*)::int from app_private.attempt_answers where owner_id=any($1::uuid[])) answers',[state.users.map(u=>u.id)])).rows[0];
        if(counts.quizzes!==accounts*quizzes || counts.versions!==accounts*quizzes*2 || counts.attempts!==accounts*quizzes*attempts || counts.answers!==accounts*quizzes*attempts*20)throw new Error('Capacity fixture counts mismatch.');
        state.phase='seeded';state.seededAt=new Date().toISOString();state.counts=counts;state.databaseBytes=Number((await db.query('select pg_database_size(current_database())::text bytes')).rows[0].bytes);await save(state);
        console.log(JSON.stringify({synthetic:true,accounts,...counts,databaseBytes:state.databaseBytes,integrityVerified:true}));
    }else{
        const state=JSON.parse(await readFile(filename,'utf8'));if(state.projectRef!==ref || !state.runId || !Array.isArray(state.users))throw new Error('Fixture cleanup scope invalid.');
        for(const user of state.users){const r=await manager.auth.admin.getUserById(user.id);if(r.error?.status===404)continue;if(r.error || r.data.user?.app_metadata.quizforge_capacity_fixture!==state.runId)throw new Error('Cleanup refused a non-fixture identity.');}
        db=await connect();const ids=state.users.map(u=>u.id);
        await db.query('begin');try{
            for(const table of ['attempt_answers','attempts'])await db.query(`delete from app_private.${table} where owner_id=any($1::uuid[])`,[ids]);
            await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=any($1::uuid[])",[ids]);
            for(const table of ['quiz_versions','quizzes','collections','activity_events','request_deduplication','recovery_sessions'])await db.query(`delete from app_private.${table} where owner_id=any($1::uuid[])`,[ids]);
            await db.query('delete from app_private.rate_limit_buckets where subject=any($1::uuid[])',[ids]);await db.query('delete from app_private.profiles where user_id=any($1::uuid[])',[ids]);await db.query('commit');
        }catch(error){await db.query('rollback');throw error;}
        for(const user of state.users){const r=await manager.auth.admin.deleteUser(user.id);if(r.error && r.error.status!==404)throw new Error('Fixture Auth cleanup incomplete.');}
        state.phase='cleaned';state.cleanedAt=new Date().toISOString();await save(state);console.log(JSON.stringify({syntheticFixturesCleaned:ids.length}));
    }
}catch(error){console.error(`Capacity fixture ${action} incomplete (${error.code??'configuration/invariant'}); private state retained, details withheld.`);process.exitCode=1;}finally{await db?.end();}
