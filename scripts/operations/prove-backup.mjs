import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import {verifyArchive} from './restore.mjs';
const root='https://api.github.com/repos/Shown246/QuizForge';
export async function storedBackup(runId,token){
    const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
    async function get(suffix){const r=await fetch(root+suffix,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('Private workflow unavailable.');return r.json();}
    const repository=await get('');if(repository.private!==true || repository.archived)throw new Error('Private active repository required.');
    const run=await get(`/actions/runs/${runId}`);
    if(run.conclusion!=='success' || run.head_branch!=='main' || run.event!=='workflow_dispatch' || run.repository.id!==repository.id || run.head_repository.id!==repository.id || run.path!=='.github/workflows/backup.yml')throw new Error('Trusted successful manual backup required.');
    const inventory=await get(`/actions/runs/${runId}/artifacts?per_page=100`);
    if(inventory.total_count!==1 || inventory.artifacts.length!==1)throw new Error('Unexpected backup artifact inventory.');
    const artifact=inventory.artifacts[0];const limit=20*1024*1024;
    if(artifact.name!==`backup-${runId}-${run.run_attempt}` || artifact.expired || artifact.size_in_bytes>limit || !/^sha256:[a-f0-9]{64}$/.test(artifact.digest??'') || Date.parse(artifact.expires_at)<=Date.now() || Date.parse(artifact.expires_at)-Date.parse(artifact.created_at)>7*86400000+60000)throw new Error('Invalid backup artifact metadata.');
    const response=await fetch(`${root}/actions/artifacts/${artifact.id}/zip`,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});
    if(response.status!==302)throw new Error('Private artifact unavailable.');
    const location=new URL(response.headers.get('location'));
    if(location.protocol!=='https:' || location.username || location.password || !(location.hostname.endsWith('.blob.core.windows.net') || location.hostname.endsWith('.githubusercontent.com')))throw new Error('Unexpected artifact storage host.');
    const download=await fetch(location,{redirect:'error',signal:AbortSignal.timeout(60000)});
    if(!download.ok || Number(download.headers.get('content-length'))>limit)throw new Error('Artifact download unavailable.');
    const chunks=[];let size=0;for await(const chunk of download.body){size+=chunk.length;if(size>limit)throw new Error('Oversized artifact.');chunks.push(chunk);}
    const zip=Buffer.concat(chunks);
    if(`sha256:${createHash('sha256').update(zip).digest('hex')}`!==artifact.digest)throw new Error('Stored artifact digest mismatch.');
    const files=unzipSync(zip,{filter:file=>{if(!['backup.age','backup.age.receipt.json'].includes(file.name) || file.originalSize>limit)throw new Error('Unexpected artifact entry.');return true;}});
    if(Object.keys(files).length!==2 || !files['backup.age'] || !files['backup.age.receipt.json'])throw new Error('Incomplete stored backup.');
    const receipt=JSON.parse(Buffer.from(files['backup.age.receipt.json']).toString('utf8'));
    const cipher=files['backup.age'];
    if(receipt.uploaded!==false || cipher.length!==receipt.encryptedBytes || createHash('sha256').update(cipher).digest('hex')!==receipt.sha256)throw new Error('Stored encrypted receipt mismatch.');
    await mkdir('.local/restore',{recursive:true,mode:0o700});
    const filename=`.local/restore/backup-${runId}.age`;await writeFile(filename,cipher,{mode:0o600});
    return {filename,receipt,artifact,run};
}
async function main(){
    const label=process.argv[2];if(!/^[a-z][a-z0-9-]{0,40}$/.test(label??''))throw new Error('Specify a unique proof label.');
    const values=parseEnv(await readFile('.local/journal-runtime.env','utf8'));const token=values.JOURNAL_GITHUB_TOKEN;
    const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
    const statefile=`.local/backup-${label}-run.json`;let state;
    try{state=JSON.parse(await readFile(statefile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    if(!state){
        // Write intent before dispatch: an ambiguous response must be inspected,
        // never automatically retried into duplicate private runner jobs.
        state={requestedAt:new Date().toISOString(),runId:null};await writeFile(statefile,JSON.stringify(state),{flag:'wx',mode:0o600});
        const response=await fetch(`${root}/actions/workflows/backup.yml/dispatches`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({ref:'main'}),signal:AbortSignal.timeout(15000)});
        if(response.status!==204)throw new Error('Backup dispatch unconfirmed.');
        state.dispatched=true;await writeFile(statefile,JSON.stringify(state),{mode:0o600});
    }
    if(!state.dispatched && !state.runId)throw new Error('Inspect ambiguous dispatch before retrying.');
    for(let i=0;i<48;i++){
        const url=state.runId?`${root}/actions/runs/${state.runId}`:`${root}/actions/workflows/backup.yml/runs?event=workflow_dispatch&per_page=20`;
        const response=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error('Backup status unavailable.');const body=await response.json();
        const candidates=state.runId?[body]:body.workflow_runs.filter(r=>Date.parse(r.created_at)>=Date.parse(state.requestedAt)-5000 && r.head_branch==='main');
        if(candidates.length>1)throw new Error('Ambiguous backup run selection.');
        const run=candidates[0];if(run){if(!state.runId){state.runId=run.id;await writeFile(statefile,JSON.stringify(state),{mode:0o600});}if(run.status==='completed'){if(run.conclusion!=='success')throw new Error('Backup workflow failed.');break;}}
        if(i===47)throw new Error('Backup proof timed out.');await new Promise(resolve=>setTimeout(resolve,15000));
    }
    const stored=await storedBackup(state.runId,token);
    const custody=JSON.parse(await readFile('.local/key-custody.json','utf8'));
    const identity=custody.backupIdentity;
    const verified=await verifyArchive(stored.filename,identity,stored.receipt.sha256);
    if(verified.header.partial || verified.header.projectRef!==new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0])throw new Error('Backup source mismatch.');
    const proof={verifiedAt:new Date().toISOString(),runId:state.runId,filename:stored.filename,artifactId:stored.artifact.id,expiresAt:stored.artifact.expires_at,...stored.receipt,privateArtifactVerified:true,decrypted:true,migrations:verified.header.migrations.length,counts:verified.manifest.tables.map(({table,count})=>({table,count})),restoreApplied:false};
    await writeFile(`.local/backup-${label}-proof.json`,JSON.stringify(proof,null,2)+'\n',{mode:0o600});
    console.log(JSON.stringify({runId:proof.runId,artifactId:proof.artifactId,snapshotAt:proof.snapshotAt,encryptedBytes:proof.encryptedBytes,decrypted:true}));
}
if(process.argv[1]?.endsWith('prove-backup.mjs'))main().catch(()=>{console.error('Real backup proof incomplete. Inspect the private run state; no automatic duplicate dispatch.');process.exitCode=1;});
