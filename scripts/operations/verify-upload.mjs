import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const [filename,artifactId]=process.argv.slice(2);
let stage='receipt';
try{
    const receipt=JSON.parse(await readFile(filename,'utf8'));const repository=process.env.GITHUB_REPOSITORY;const token=process.env.GITHUB_TOKEN;
    if(!/^\d{1,20}$/.test(artifactId??'') || !/^[\w.-]+\/[\w.-]+$/.test(repository??'') || !token || receipt.uploaded!==false || !/^[a-f0-9]{64}$/.test(receipt.sha256))throw new Error();
    const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
    const root=`https://api.github.com/repos/${repository}`;
    stage='repository';
    const repo=await fetch(root,{headers,signal:AbortSignal.timeout(15000)});if(!repo.ok)throw new Error();
    const repositoryInfo=await repo.json();if(repositoryInfo.private!==true || !Number.isSafeInteger(repositoryInfo.id))throw new Error();
    stage='artifact_metadata';
    let artifact;let metadataAttempts=0;
    // Upload finalization can precede API metadata visibility. Retry only reads,
    // retaining every provenance/digest/retention requirement on every attempt.
    for(let attempt=0;attempt<5;attempt++){
        metadataAttempts++;
        const response=await fetch(`${root}/actions/artifacts/${artifactId}`,{headers,signal:AbortSignal.timeout(15000)});
        const candidate=response.ok?await response.json():null;
        if(candidate && candidate.id===Number(artifactId) && candidate.expired===false && candidate.name===`backup-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}` && /^sha256:[a-f0-9]{64}$/.test(candidate.digest??'') && candidate.workflow_run?.id===Number(process.env.GITHUB_RUN_ID) && candidate.workflow_run?.repository_id===repositoryInfo.id && candidate.workflow_run?.head_repository_id===repositoryInfo.id && Number.isFinite(Date.parse(candidate.expires_at)) && Number.isFinite(Date.parse(candidate.created_at)) && Date.parse(candidate.expires_at)>=Date.now()+6.9*86400000 && Date.parse(candidate.expires_at)-Date.parse(candidate.created_at)<=7*86400000+60000){artifact=candidate;break;}
        if(attempt<4){console.warn(JSON.stringify({action:'backup_verification_retry',stage,attempt:attempt+1}));await new Promise(resolve=>setTimeout(resolve,500*2**attempt));}
    }
    if(!artifact)throw new Error();
    // Download and inspect the archive, not just an upload acknowledgement.
    // The backup-sized archive is bounded by the explicit free-storage gate.
    stage='archive_redirect';
    const archive=await fetch(`${root}/actions/artifacts/${artifactId}/zip`,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});
    if(archive.status!==302)throw new Error();
    const url=new URL(archive.headers.get('location'));if(url.protocol!=='https:' || !(url.hostname.endsWith('.blob.core.windows.net') || url.hostname.endsWith('.githubusercontent.com')))throw new Error();
    const limit=Number(process.env.BACKUP_MAX_ARCHIVE_BYTES);
    if(!Number.isSafeInteger(limit) || limit<1024 || limit>512*1024*1024 || artifact.size_in_bytes>limit)throw new Error();
    stage='archive_download';
    const download=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(60000)});if(!download.ok || Number(download.headers.get('content-length'))>limit)throw new Error();
    const chunks=[];let size=0;for await(const chunk of download.body){size+=chunk.length;if(size>limit)throw new Error();chunks.push(chunk);}
    const bytes=Buffer.concat(chunks);if(`sha256:${createHash('sha256').update(bytes).digest('hex')}`!==artifact.digest)throw new Error();
    stage='archive_contents';
    const {unzipSync}=await import('fflate');const files=unzipSync(bytes,{filter:f=>{if(f.originalSize>limit)throw new Error();return true;}});
    const encrypted=files['backup.age'],stored=files['backup.age.receipt.json'];
    if(Object.keys(files).length!==2 || !encrypted || !stored || encrypted.length!==receipt.encryptedBytes || createHash('sha256').update(encrypted).digest('hex')!==receipt.sha256 || Buffer.from(stored).toString('utf8')!==(await readFile(filename,'utf8')))throw new Error();
    const digest=createHash('sha256').update(JSON.stringify({artifactId:artifact.id,archiveDigest:artifact.digest,...receipt})).digest('hex');
    stage='heartbeat';
    const status=await fetch(new URL('/api/internal/backup-status',process.env.APP_ORIGIN),{method:'POST',headers:{Authorization:`Bearer ${process.env.BACKUP_WORKER_SECRET}`,'Content-Type':'application/json',...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET?{'x-vercel-protection-bypass':process.env.VERCEL_AUTOMATION_BYPASS_SECRET}:{})},body:JSON.stringify({operation:'backup-success',snapshotAt:receipt.snapshotAt,receiptDigest:digest}),redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!status.ok)throw new Error();
    console.log(JSON.stringify({verified:true,artifactId:artifact.id,snapshotAt:receipt.snapshotAt,encryptedBytes:receipt.encryptedBytes,metadataAttempts}));
}catch{console.error(`Backup verification failed at ${stage}. No success may be assumed.`);process.exitCode=1;}
