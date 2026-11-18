import {request} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {connect} from '../database.mjs';
const [ref,runLabel='measured',durationText='900',concurrencyText='10',fixtureLabel='representative']=process.argv.slice(2);
const seconds=Number(durationText),concurrency=Number(concurrencyText);
if(ref!=='sbbkhwkbhnylhnpsriru' || !/^[a-z][a-z0-9-]{0,30}$/.test(runLabel) || !Number.isInteger(seconds)||seconds<20||seconds>1800||!Number.isInteger(concurrency)||concurrency<2||concurrency>10)throw new Error('Specify the isolated project, run label, 20–1800 seconds and 2–10 learners.');
if(!/^[a-z][a-z0-9-]{0,30}$/.test(fixtureLabel))throw new Error('Specify a bounded local fixture label.');
const fixture=JSON.parse(await readFile(`.local/load-${fixtureLabel}.json`,'utf8'));
if(seconds>=900 && (fixture.users?.length!==100 || fixture.shape?.quizzes!==20 || fixture.shape?.questions!==20 || fixture.shape?.versions!==2 || fixture.shape?.attempts!==10))throw new Error('Formal measurement requires the complete representative fixture.');
const target=JSON.parse(await readFile('.local/load-target.json','utf8'));
const config=parseEnv(await readFile('.local/load-app.env','utf8'));
if(fixture.projectRef!==ref || fixture.phase!=='seeded' || target.projectId!=='prj_bnYAhQrXSL08LRdoUtEtOY3VYlQD' || target.origin!==config.APP_ORIGIN || !config.APP_ORIGIN.startsWith('https://quizforge-load-test-') || config.NEXT_PUBLIC_SUPABASE_URL!==`https://${ref}.supabase.co`)throw new Error('Isolated hosted load target/fixture mismatch.');
const reportFile=`.local/load-report-${runLabel}.json`;
try{await readFile(reportFile);throw new Error('Use a new run label; never overwrite measured evidence.');}catch(error){if(error.code!=='ENOENT')throw error;}
const samples=new Map();const cold=[];const pressure=[];const contexts=[];
const failures=[];
const networkFailures={};
let unexpected=0,retries=0,requests=0,responseBytes=0,completed=0,imports=0,isolationProbes=0,defects=0,learnerFailures=0,pressureFailure=false;
let startedAt,deadline,stopping=false;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const document={schemaVersion:1,questions:Array.from({length:20},(_,i)=>({text:`Mixed import question ${i+1} বাংলা`,options:['First','Second','Third'],correctAnswerIndex:0,explanation:'Imported immutable explanation.'}))};
function safePlayer(value){return value===null || typeof value!=='object' || Object.entries(value).every(([key,child])=>!['correctAnswerIndex','explanation','isCorrect'].includes(key)&&safePlayer(child));}
async function send(context,category,method,url,data,expected=200,key){
    for(let retry=0;retry<4;retry++){
        const start=performance.now();let status=0;
        try{
            const response=await context.fetch(url,{method,maxRedirects:0,...(data?{data}:{}),...(key?{headers:{'Idempotency-Key':key}}:{})});status=response.status();
            const bytes=await response.body();responseBytes+=bytes.length;requests++;
            const elapsed=performance.now()-start;samples.set(category,[...(samples.get(category)??[]),{ms:elapsed,status}]);
            if(status!==expected){unexpected++;const error=new Error('Unexpected load HTTP outcome.');error.code=`HTTP_${status}`;throw error;}
            return bytes.length?JSON.parse(bytes.toString('utf8')):null;
        }catch(error){
            if(!status){requests++;unexpected++;samples.set(category,[...(samples.get(category)??[]),{ms:performance.now()-start,status:0}]);const kind=error.message?.match(/ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|Timeout \d+ms exceeded/)?.[0]??'network';networkFailures[kind]=(networkFailures[kind]??0)+1;}
            if(retry===3 || (status && status<500))throw error;
            retries++;await sleep(500*2**retry);
        }
    }
}
const db=await connect();
async function observe(){const r=(await db.query("select clock_timestamp() at,pg_database_size(current_database())::text database_bytes,(select count(*)::int from pg_stat_activity where datname=current_database()) connections,(select count(*)::int from pg_stat_activity where datname=current_database() and state='active') active,(select count(*)::int from pg_stat_activity where datname=current_database() and wait_event_type='Lock') waiting_locks,blks_read::text,blks_hit::text,deadlocks::text,temp_bytes::text from pg_stat_database where datname=current_database()")).rows[0];pressure.push(r);}
try{
    await observe();
    for(const user of fixture.users.slice(0,concurrency)){
        const context=await request.newContext({baseURL:config.APP_ORIGIN,timeout:15000,extraHTTPHeaders:{Origin:config.APP_ORIGIN,'x-vercel-protection-bypass':config.VERCEL_AUTOMATION_BYPASS_SECRET}});contexts.push(context);
        const t=performance.now();const auth=await send(context,'sign_in','POST','/api/auth/sign-in',{email:user.email,password:user.password});assert.equal(auth.data.owner,user.id);
        cold.push({category:'first_sign_in',ms:performance.now()-t});
        const profile=await send(context,'account','GET','/api/v1/me');assert.equal(profile.data.id,user.id);
    }
    // Login/cold observations precede the timed workload and are reported apart.
    samples.clear();requests=0;unexpected=0;responseBytes=0;retries=0;for(const key of Object.keys(networkFailures))delete networkFailures[key];
    startedAt=new Date().toISOString();deadline=Date.now()+seconds*1000;
    const observer=(async()=>{while(!stopping && Date.now()<deadline){await sleep(Math.min(15000,Math.max(0,deadline-Date.now())));if(!stopping){await observe();await writeFile(`.local/load-progress-${runLabel}.json`,JSON.stringify({observedAt:new Date().toISOString(),elapsedSeconds:(Date.now()-Date.parse(startedAt))/1000,requests,unexpected,completed,learnerFailures}),{mode:0o600});}}})().catch(()=>{pressureFailure=true;});
    await Promise.all(contexts.map(async(context,index)=>{
        const foreign=fixture.users[(index+1)%concurrency];let cycle=0,submittedCount=0;
        let initial;
        try{initial=(await send(context,'read','GET','/api/v1/progress/summary')).data.completedAttempts;}catch(error){learnerFailures++;deadline=Date.now();failures.push({code:error.code??'request',location:'initial progress'});return;}
        while(Date.now()<deadline){
            const cycleStarted=Date.now();
            try{
                const library=await send(context,'read','GET','/api/v1/quizzes?limit=50');assert.ok(library.data.length>=fixture.shape.quizzes);
                const quiz=(await send(context,'read','GET',`/api/v1/quizzes/${library.data[cycle%fixture.shape.quizzes].id}`)).data;
                const summary=(await send(context,'read','GET','/api/v1/progress/summary')).data;
                assert.equal(summary.completedAttempts,initial+submittedCount);
                if(cycle%6===0){
                    const saved=(await send(context,'save','POST',`/api/v1/quizzes/${quiz.id}/versions`,{document,expectedRevision:quiz.revision,baseVersionId:quiz.versionId},200,randomUUID())).data;
                    Object.assign(quiz,saved);imports++;
                }
                const mode=cycle%2?'exam':'practice';
                const started=(await send(context,'start','POST',`/api/v1/quizzes/${quiz.id}/attempts`,{mode,expectedVersionId:quiz.versionId},201,randomUUID())).data;
                assert.ok(safePlayer(started));
                const active=(await send(context,'read','GET',`/api/v1/attempts/${started.id}`)).data;assert.equal(active.id,started.id);
                if(mode==='practice')await send(context,'check','POST',`/api/v1/attempts/${started.id}/check`,{questionId:started.questions[0].id,selectedOptionIndex:0});
                const answers=started.questions.map((q,i)=>({questionId:q.id,selectedOptionIndex:(i+1)%7===0?null:0}));
                const body={answers,confirmUnanswered:true};const result=(await send(context,'submit','POST',`/api/v1/attempts/${started.id}/submit`,body)).data;
                assert.equal(result.totalCount,20);assert.equal(result.unansweredCount,2);
                const expected=quiz.versionNumber>2?18:6;assert.equal(result.correctCount,expected);
                const repeated=(await send(context,'submit_retry','POST',`/api/v1/attempts/${started.id}/submit`,body)).data;assert.deepEqual(repeated,result);
                const review=(await send(context,'read','GET',`/api/v1/attempts/${started.id}/results`)).data;assert.equal(review.correctCount,expected);assert.equal(review.versionId,started.versionId);
                await send(context,'isolation_probe','GET',`/api/v1/quizzes/${foreign.quizzes[0].id}`,undefined,404);isolationProbes++;
                submittedCount++;completed++;cycle++;
            }catch(error){if(error.code==='ERR_ASSERTION')defects++;learnerFailures++;deadline=Date.now();failures.push({code:error.code??'request',location:error.stack?.split('\n').find(line=>line.includes('load-run.mjs'))?.trim()});break;}
            await sleep(Math.min(Math.max(0,12000-(Date.now()-cycleStarted)),Math.max(0,deadline-Date.now())));
        }
    }));
    stopping=true;await observer;await observe();
    const elapsedSeconds=(Date.now()-Date.parse(startedAt))/1000;
    const operations=Object.fromEntries([...samples].map(([name,rows])=>{const times=rows.filter(r=>r.status>0 && r.status<500).map(r=>r.ms).sort((a,b)=>a-b);const p=n=>times.length?times[Math.min(times.length-1,Math.ceil(times.length*n)-1)]:null;return [name,{count:rows.length,p50Ms:p(.5),p95Ms:p(.95),maxMs:times.at(-1)??null,statuses:rows.reduce((a,r)=>({...a,[r.status]:(a[r.status]??0)+1}),{})}];}));
    const report={startedAt,finishedAt:new Date().toISOString(),elapsedSeconds,requestedSeconds:seconds,concurrency,hosted:true,dataApiPool:target.dataApiPool??null,region:target.region??'sin1',callerEnvironment:'Windows / Asia-Dhaka; physical network location not independently verified',dataset:fixture.counts,datasetAccounts:fixture.users.length,requests,unexpected,retries,networkFailures,unexpectedPercent:requests?100*unexpected/requests:null,completed,imports,isolationProbes,scoringIsolationOrDataLossDefects:defects,learnerFailures,failures,responseBodyBytes:responseBytes,providerTransferUsageMeasured:false,operations,cold,pressure,pressureFailure,meetsDuration:elapsedSeconds>=900 && seconds>=900,meetsTargets:!pressureFailure&&learnerFailures===0&&defects===0&&unexpected/requests<.01&&(operations.read?.p95Ms??Infinity)<=1000&&(operations.check?.p95Ms??Infinity)<=1000&&(operations.submit?.p95Ms??Infinity)<=2000};
    await writeFile(reportFile,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(JSON.stringify({report:reportFile,elapsedSeconds,requests,unexpected,completed,defects,learnerFailures,readP95Ms:operations.read?.p95Ms,checkP95Ms:operations.check?.p95Ms,submitP95Ms:operations.submit?.p95Ms,meetsTargets:report.meetsTargets}));
    if(!report.meetsTargets)process.exitCode=1;
}catch{console.error('Hosted mixed-load setup failed; private details withheld.');process.exitCode=1;}
finally{stopping=true;await Promise.allSettled(contexts.map(c=>c.dispose()));await db.end();}
