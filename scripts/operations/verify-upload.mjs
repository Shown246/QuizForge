import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const [filename,artifactId]=process.argv.slice(2);
try{
    const receipt=JSON.parse(await readFile(filename,'utf8'));const repository=process.env.GITHUB_REPOSITORY;const token=process.env.GITHUB_TOKEN;
    if(!/^\d{1,20}$/.test(artifactId??'') || !/^[\w.-]+\/[\w.-]+$/.test(repository??'') || !token || receipt.uploaded!==false || !/^[a-f0-9]{64}$/.test(receipt.sha256))throw new Error();
    const headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
    const root=`https://api.github.com/repos/${repository}`;
    const repo=await fetch(root,{headers,signal:AbortSignal.timeout(15000)});if(!repo.ok || (await repo.json()).private!==true)throw new Error();
    const response=await fetch(`${root}/actions/artifacts/${artifactId}`,{headers,signal:AbortSignal.timeout(15000)});if(!response.ok)throw new Error();
    const artifact=await response.json();
    if(artifact.expired || artifact.name!==`backup-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}` || !/^sha256:[a-f0-9]{64}$/.test(artifact.digest??'') || artifact.workflow_run?.id!==Number(process.env.GITHUB_RUN_ID) || artifact.workflow_run?.repository_id!==artifact.workflow_run?.head_repository_id || Date.parse(artifact.expires_at)<Date.now()+6.9*86400000 || Date.parse(artifact.expires_at)-Date.parse(artifact.created_at)>7*86400000+60000)throw new Error();
    // Download and inspect the archive, not just an upload acknowledgement.
    // The backup-sized archive is bounded by the explicit free-storage gate.
    const archive=await fetch(`${root}/actions/artifacts/${artifactId}/zip`,{headers,redirect:'manual',signal:AbortSignal.timeout(15000)});
    if(archive.status!==302)throw new Error();
    const url=new URL(archive.headers.get('location'));if(url.protocol!=='https:' || !(url.hostname.endsWith('.blob.core.windows.net') || url.hostname.endsWith('.githubusercontent.com')))throw new Error();
    const limit=Number(process.env.BACKUP_MAX_ARCHIVE_BYTES);
    if(!Number.isSafeInteger(limit) || limit<1024 || limit>512*1024*1024 || artifact.size_in_bytes>limit)throw new Error();
    const download=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(60000)});if(!download.ok || Number(download.headers.get('content-length'))>limit)throw new Error();
    const chunks=[];let size=0;for await(const chunk of download.body){size+=chunk.length;if(size>limit)throw new Error();chunks.push(chunk);}
    const bytes=Buffer.concat(chunks);if(`sha256:${createHash('sha256').update(bytes).digest('hex')}`!==artifact.digest)throw new Error();
    const {unzipSync}=await import('fflate');const files=unzipSync(bytes,{filter:f=>{if(f.originalSize>limit)throw new Error();return true;}});
    const encrypted=files['backup.age'],stored=files['backup.age.receipt.json'];
    if(Object.keys(files).length!==2 || !encrypted || !stored || encrypted.length!==receipt.encryptedBytes || createHash('sha256').update(encrypted).digest('hex')!==receipt.sha256 || Buffer.from(stored).toString('utf8')!==(await readFile(filename,'utf8')))throw new Error();
    const digest=createHash('sha256').update(JSON.stringify({artifactId:artifact.id,archiveDigest:artifact.digest,...receipt})).digest('hex');
    const status=await fetch(new URL('/api/internal/backup-status',process.env.APP_ORIGIN),{method:'POST',headers:{Authorization:`Bearer ${process.env.BACKUP_WORKER_SECRET}`,'Content-Type':'application/json',...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET?{'x-vercel-protection-bypass':process.env.VERCEL_AUTOMATION_BYPASS_SECRET}:{})},body:JSON.stringify({operation:'backup-success',snapshotAt:receipt.snapshotAt,receiptDigest:digest}),redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!status.ok)throw new Error();
    console.log(JSON.stringify({verified:true,artifactId:artifact.id,snapshotAt:receipt.snapshotAt,encryptedBytes:receipt.encryptedBytes}));
}catch{console.error('Backup upload/read-back/heartbeat verification failed. No success may be assumed.');process.exitCode=1;}
