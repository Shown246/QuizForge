import 'server-only';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { canonical } from '../../../lib/validation/canonical';
import { journalKeys, openJournal, sealJournal, validTombstone, type DeletionJournal, type Tombstone } from './journal';

type Artifact = {id:number;name:string;expired:boolean;size_in_bytes:number;digest:string;created_at:string;expires_at:string;workflow_run:{head_branch:string;repository_id:number;head_repository_id:number}};
const day=86400000;
export function githubJournal(): DeletionJournal {
    const repository=process.env.JOURNAL_GITHUB_REPOSITORY; const token=process.env.JOURNAL_GITHUB_TOKEN; const ref=process.env.JOURNAL_GITHUB_REF ?? 'main';
    if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository) || !token || token.length<20 || !/^[\w./-]{1,128}$/.test(ref)) throw new Error('Invalid private journal configuration.');
    const {keyId,keys}=journalKeys(); const base=`https://api.github.com/repos/${repository}`;
    async function api(suffix:string,init:RequestInit={}) {
        const response=await fetch(base+suffix,{...init,headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(2500)});
        if (!response.ok) throw new Error('Private journal request unavailable.');
        return response;
    }
    async function privacy() {
        const repo=await (await api('')).json() as {private:boolean;archived:boolean;id:number};
        if (repo.private!==true || repo.archived || !Number.isSafeInteger(repo.id)) throw new Error('Journal requires active private storage.');
        return repo.id;
    }
    async function archive(artifact:Artifact):Promise<Uint8Array> {
        const response=await fetch(`${base}/actions/artifacts/${artifact.id}/zip`,{headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'},redirect:'manual',signal:AbortSignal.timeout(2500)});
        if (response.status!==302) throw new Error('Journal archive unavailable.');
        const location=response.headers.get('location'); if (!location) throw new Error('Missing journal archive.');
        const url=new URL(location);
        if (url.protocol!=='https:' || url.username || url.password || !(url.hostname.endsWith('.blob.core.windows.net') || url.hostname.endsWith('.githubusercontent.com'))) throw new Error('Untrusted artifact download host.');
        // Do not forward the repository credential to the signed storage URL.
        const downloaded=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(2500)});
        if (!downloaded.ok || Number(downloaded.headers.get('content-length'))>32768) throw new Error('Invalid journal archive.');
        const reader=downloaded.body?.getReader(); if (!reader) throw new Error('Empty journal archive.');
        const chunks:Uint8Array[]=[];let size=0;
        try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>32768){await reader.cancel();throw new Error('Oversized journal archive.');}chunks.push(value);}}finally{reader.releaseLock();}
        const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
        if (`sha256:${createHash('sha256').update(bytes).digest('hex')}`!==artifact.digest) throw new Error('Journal archive digest mismatch.');
        return bytes;
    }
    return {
        async persist(tombstone:Tombstone) {
            if (!validTombstone(tombstone)) throw new Error('Invalid tombstone.');
            const repositoryId=await privacy(); const name=`journal-v1-${tombstone.requestId}`;
            const list=await (await api(`/actions/artifacts?name=${encodeURIComponent(name)}&per_page=100`)).json() as {total_count:number;artifacts:Artifact[]};
            if (!Number.isSafeInteger(list.total_count) || list.total_count>100 || list.artifacts.length!==list.total_count) throw new Error('Incomplete journal inventory.');
            for (const artifact of list.artifacts.sort((a,b)=>b.id-a.id)) {
                if (artifact.name!==name || artifact.expired || Date.parse(artifact.expires_at)<=Date.now()+8*day) continue;
                if (!Number.isSafeInteger(artifact.id) || artifact.id<=0 || !Number.isFinite(Date.parse(artifact.expires_at)) || Date.parse(artifact.expires_at)-Date.parse(artifact.created_at)>14*day+60000 || artifact.size_in_bytes>32768 || !/^sha256:[a-f0-9]{64}$/.test(artifact.digest) || artifact.workflow_run?.repository_id!==repositoryId || artifact.workflow_run.head_repository_id!==repositoryId || artifact.workflow_run.head_branch!==ref) throw new Error('Unverified journal artifact.');
                const bytes=await archive(artifact);
                const files=unzipSync(bytes,{filter:file=>{if(file.name!=='journal.json' || file.originalSize>16384) throw new Error('Unexpected journal archive entry.');return true;}});
                if (!files['journal.json'] || Object.keys(files).length!==1) throw new Error('Journal record missing.');
                const record=openJournal(Buffer.from(files['journal.json']).toString('utf8'),tombstone.requestId,keys);
                if (canonical(record.tombstone)!==canonical(tombstone)) throw new Error('Journal request conflict.');
                const expiresAt=new Date(Math.min(Date.parse(record.expiresAt),Date.parse(artifact.expires_at))).toISOString();
                if (Date.parse(expiresAt)<=Date.now()+8*day) continue;
                return {receipt:`github-v1:${artifact.id}:${artifact.digest.slice(7)}`,expiresAt};
            }
            const encrypted=sealJournal(tombstone,keyId,keys);
            await api('/actions/workflows/deletion-journal.yml/dispatches',{method:'POST',body:JSON.stringify({ref,inputs:{request_id:tombstone.requestId,encrypted_payload:encrypted}})});
            // A future leased invocation must observe the durable artifact.
            throw new Error('Journal artifact pending verification.');
        },
        async cleanup() {await privacy();return 0;}, // Retention is enforced by immutable artifact metadata and Actions, not dispatch success.
    };
}
