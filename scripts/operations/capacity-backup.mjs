import {readFile,writeFile} from 'node:fs/promises';
import {connect} from '../database.mjs';
import {encryptedExport} from './backup.mjs';
import {verifyArchive} from './restore.mjs';
const label=process.argv[2];if(!/^[a-z][a-z0-9-]{0,30}$/.test(label??''))throw new Error('Specify a new measurement label.');
process.loadEnvFile('.local/backup-public.env');
const fixture=JSON.parse(await readFile('.local/load-representative.json','utf8'));
if(fixture.phase!=='seeded' || fixture.users.length!==100 || fixture.projectRef!=='sbbkhwkbhnylhnpsriru' || new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname!==`${fixture.projectRef}.supabase.co`)throw new Error('Isolated representative workload required.');
const db=await connect();
try{
    await db.query("begin isolation level repeatable read read only;set local statement_timeout='60s';set local idle_in_transaction_session_timeout='60s'");
    const started=Date.now(),filename=`.local/capacity-${label}.age`;
    const receipt=await encryptedExport(db,filename,{projectRef:fixture.projectRef,maximumBytes:100*1024*1024,commit:process.env.CAPACITY_SOURCE_COMMIT??null});
    await db.query('commit');
    const custody=JSON.parse(await readFile('.local/key-custody.json','utf8'));
    const verified=await verifyArchive(filename,custody.backupIdentity,receipt.sha256);
    const proof={...receipt,wire:verified.header.tools.wire??'json-row',elapsedSeconds:(Date.now()-started)/1000,fixtureAccounts:100,sourceProtocol31DayBytes:receipt.sourceProtocolBytes*31,logical31DayBytes:receipt.logicalBytes*31,sevenEncryptedArchivesBytes:receipt.encryptedBytes*7,counts:verified.manifest.tables.map(({table,count})=>({table,count})),decrypted:true,privateStorageUploaded:false};
    await writeFile(`.local/capacity-${label}-proof.json`,JSON.stringify(proof,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(JSON.stringify(proof));
}catch{await db.query('rollback');console.error('Representative encrypted size/transfer measurement incomplete; private details withheld.');process.exitCode=1;}
finally{await db.end();}
