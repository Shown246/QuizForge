import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {connect} from '../../scripts/database.mjs';
import {createFixtures,removeFixtures} from '../../scripts/fixtures.mjs';
import {snapshotLines,clearedAuth} from '../../scripts/operations/snapshot.mjs';
import {encryptedExport} from '../../scripts/operations/backup.mjs';
import {verifyArchive,validateRecords,verifyRestoredData} from '../../scripts/operations/restore.mjs';
const exec=promisify(execFile);
// Cross-region hosted CI took about 148 seconds with the representative database
// present. This is an export-integrity fixture, not the learner latency benchmark.
test('real snapshot preserves IDs/history/versions and retry protection, encrypts without plaintext, detects loss/corruption',{timeout:240000},async()=>{
    const directory=await mkdtemp(path.join(tmpdir(),'quizforge-backup-'));const db=await connect();let users=[];
    const previous=process.env.BACKUP_AGE_RECIPIENT;
    try{
        const identity=path.join(directory,'identity.key');
        await exec(path.resolve('.local/tools/age',process.platform==='win32'?'age-keygen.exe':'age-keygen'),['-o',identity],{windowsHide:true,timeout:5000});
        process.env.BACKUP_AGE_RECIPIENT=(await readFile(identity,'utf8')).match(/age1[0-9a-z]{58}/)[0];
        users=await createFixtures();
        await db.query('begin isolation level repeatable read');
        await db.query('set local role authenticated');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:users[0].id,role:'authenticated'})]);
        const rpc=async(name,input)=>(await db.query(`select public.${name}($1::jsonb) as data`,[JSON.stringify(input)])).rows[0].data;
        const collection=(await rpc('quizforge_collections',{operation:'create',key:randomUUID(),name:'Backup fixture'})).data;
        const q=(await rpc('quizforge_quizzes',{operation:'create',key:randomUUID(),collectionId:collection.id,title:'Original বাংলা',document:{schemaVersion:1,questions:[{text:'বাংলা é',options:['A','B'],correctAnswerIndex:0},{text:'Second question',options:['A','B'],correctAnswerIndex:0},{text:'Third question',options:['A','B'],correctAnswerIndex:0}]}})).data;
        const a=(await rpc('quizforge_attempts',{operation:'start',key:randomUUID(),id:q.id,expectedVersionId:q.versionId,mode:'exam'})).data;
        await rpc('quizforge_attempts',{operation:'submit',id:a.id,confirmUnanswered:true,answers:a.questions.map(x=>({questionId:x.id,selectedOptionIndex:0}))});
        const expired=(await rpc('quizforge_attempts',{operation:'start',key:randomUUID(),id:q.id,expectedVersionId:q.versionId,mode:'practice'})).data;
        await db.query('reset role');
        await db.query('alter table app_private.attempts disable trigger guard_attempt');
        await db.query("update app_private.attempts set started_at=now()-interval '2 days',expires_at=now()-interval '1 day' where id=$1",[expired.id]);
        await db.query('alter table app_private.attempts enable trigger guard_attempt');
        await db.query('update auth.users set recovery_token=$1 where id=$2',['never-export-this-token',users[0].id]);
        const options={projectRef:new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0],ownerIds:users.map(u=>u.id),fetchRows:2};
        const lines=[];for await(const line of snapshotLines(db,options))lines.push(line);
        const verified=await validateRecords(lines.map(line=>JSON.parse(line)));
        const answerRows=lines.map(line=>JSON.parse(line)).filter(r=>r.table==='app_private.attempt_answers');assert.equal(answerRows.length,3);assert.ok(answerRows.every(r=>r.row.attempt_id===a.id&&r.row.owner_id===users[0].id));
        assert.equal(verified.header.partial,true);assert.equal(verified.manifest.tables.find(t=>t.table==='app_private.attempts').count,1);
        const content=lines.join('');assert.ok(!content.includes('never-export-this-token'));assert.ok(content.includes(q.versionId));assert.ok(content.includes(a.id));assert.ok(!lines.map(line=>JSON.parse(line)).some(r=>r.table==='app_private.attempts' && r.row?.id===expired.id));assert.ok(content.includes('attempt-retired'));
        const account=lines.map(line=>JSON.parse(line)).find(r=>r.table==='auth.users' && r.row?.id===users[0].id).row;
        for(const [key,value]of Object.entries(clearedAuth))assert.equal(account[key],value);
        await verifyRestoredData(db);
        const filename=path.join(directory,'backup.age');const receipt=await encryptedExport(db,filename,options);
        assert.equal(receipt.uploaded,false);assert.ok(receipt.logicalBytes>receipt.encryptedBytes);assert.ok(receipt.sourceProtocolBytes>0);const encrypted=await readFile(filename);assert.ok(!encrypted.includes(Buffer.from('Original')));assert.ok(!encrypted.includes(Buffer.from(users[0].id)));
        const opened=await verifyArchive(filename,identity,receipt.sha256);assert.deepEqual(opened.manifest.tables,verified.manifest.tables);
        await assert.rejects(verifyArchive(filename,identity,'a'.repeat(64)),/digest/);
        const broken=lines.map(line=>JSON.parse(line));broken.splice(broken.findIndex(r=>r.table==='app_private.attempts'),1);await assert.rejects(validateRecords(broken),/manifest/);
        await writeFile(filename,encrypted.subarray(0,encrypted.length-20));await assert.rejects(verifyArchive(filename,identity,receipt.sha256),/digest/);
        console.log('Synthetic encrypted archive bytes:',receipt.encryptedBytes);
    }finally{
        await db.query('rollback');if(users.length)await removeFixtures(db,users);await db.end();
        if(previous===undefined)delete process.env.BACKUP_AGE_RECIPIENT;else process.env.BACKUP_AGE_RECIPIENT=previous;
        const resolved=path.resolve(directory);if(path.dirname(resolved)!==path.resolve(tmpdir()) || !path.basename(resolved).startsWith('quizforge-backup-'))throw new Error('Unexpected temporary test path.');
        await rm(resolved,{recursive:true,force:true});
    }
});
