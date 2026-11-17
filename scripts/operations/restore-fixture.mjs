import {randomUUID} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {createClient} from '@supabase/supabase-js';
import {admin} from '../fixtures.mjs';
import {target} from '../database.mjs';
const filename='.local/restore-fixture.json';
const options={auth:{persistSession:false,autoRefreshToken:false}};
export async function learner(user,url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY){
    const client=createClient(url,key,options);
    const signed=await client.auth.signInWithPassword({email:user.email,password:user.password});
    if(signed.error || signed.data.user?.id!==user.id)throw new Error('Fixture sign-in failed.');
    return {client,session:signed.data.session};
}
export async function call(client,name,input){const r=await client.rpc(name,{input});if(r.error || r.data?.error)throw new Error('Fixture operation failed.');return r.data;}
export async function seedRestoreFixture(){
    target();
    try{await readFile(filename);throw new Error('A restore fixture already exists; inspect its state before another run.');}catch(error){if(error.code!=='ENOENT')throw error;}
    const state={version:1,runId:randomUUID(),projectRef:new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0],phase:'creating',users:[]};
    const save=()=>writeFile(filename,JSON.stringify(state,null,2)+'\n',{mode:0o600});await save();
    const manager=admin();
    for(const label of ['historical','other-owner','deleted-account']){
        const credentials={label,email:`restore-${state.runId}-${label}@example.invalid`,password:randomUUID()+'aA1!'};
        const r=await manager.auth.admin.createUser({email:credentials.email,password:credentials.password,email_confirm:true,app_metadata:{quizforge_restore_drill:state.runId}});
        if(r.error || !r.data.user)throw new Error('Fixture identity creation failed.');
        const user={...credentials,id:r.data.user.id};state.users.push(user);await save();
        const {client,session}=await learner(user);user.oldAccessToken=session.access_token;await save();
        const collection=(await call(client,'quizforge_collections',{operation:'create',key:randomUUID(),name:'Restore drill বাংলা'})).data;
        user.collectionId=collection.id;await save();
        const document={schemaVersion:1,questions:[0,1,0].map((answer,i)=>({text:`Historical বাংলা ${i+1}`,options:['First','Second'],correctAnswerIndex:answer,explanation:'Pinned explanation'}))};
        async function quiz(title){return (await call(client,'quizforge_quizzes',{operation:'create',key:randomUUID(),collectionId:collection.id,title,document})).data;}
        async function complete(q,answers){const a=(await call(client,'quizforge_attempts',{operation:'start',key:randomUUID(),id:q.id,expectedVersionId:q.versionId,mode:'exam'})).data;await call(client,'quizforge_attempts',{operation:'submit',id:a.id,confirmUnanswered:true,answers:a.questions.map((x,i)=>({questionId:x.id,selectedOptionIndex:answers[i]}))});return {id:a.id,review:(await call(client,'quizforge_attempts',{operation:'results',id:a.id})).data};}
        user.quiz=await quiz('Original historical title');await save();
        user.first=await complete(user.quiz,[0,1,null]);await save();
        if(label==='historical'){
            const next=(await call(client,'quizforge_quizzes',{operation:'version',id:user.quiz.id,key:randomUUID(),expectedRevision:user.quiz.revision,baseVersionId:user.quiz.versionId,document:{...document,questions:document.questions.map(q=>({...q,text:'Version two '+q.text,correctAnswerIndex:1-q.correctAnswerIndex}))}})).data;
            user.latest=next;await save();
            const patched=(await call(client,'quizforge_quizzes',{operation:'patch',id:user.quiz.id,key:randomUUID(),expectedRevision:next.revision,title:'Current edited title'})).data;
            user.latest={...next,...patched};await save();
            user.second=await complete({...user.quiz,versionId:next.versionId},[1,0,1]);await save();
            user.deletedQuiz=await quiz('Delete after snapshot');await save();
            user.deletedAttempt=await complete(user.deletedQuiz,[0,1,0]);await save();
        }
        user.summary=(await call(client,'quizforge_progress',{operation:'summary'})).data;await save();
    }
    state.phase='seeded';state.seededAt=new Date().toISOString();await save();
    console.log(JSON.stringify({seeded:true,syntheticOwners:state.users.length,quizzes:4,versions:5,completedAttempts:5}));
}
if(process.argv[1]?.endsWith('restore-fixture.mjs'))seedRestoreFixture().catch(()=>{console.error('Controlled restore fixture failed; inspect its private state before retrying.');process.exitCode=1;});
