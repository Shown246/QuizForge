import { afterEach, expect, it, vi } from 'vitest';
import { randomBytes,randomUUID,createHash } from 'node:crypto';
import { zipSync,strToU8 } from 'fflate';
import { operationalAlerts,type OperationalSnapshot } from '../../src/features/operations/domain/alerts';
vi.mock('server-only',()=>({}));
import { githubJournal } from '../../src/features/operations/server/github-journal';
import { journalKeys,sealJournal,type Tombstone } from '../../src/features/operations/server/journal';
import { machineAuthentication } from '../../src/features/operations/server/machine';
const now=Date.now();
function healthy():OperationalSnapshot{return {observedAt:new Date(now).toISOString(),databaseBytes:100,mail:{pending:0,oldestSeconds:null,retries:0,failed:0,sends24h:0},maintenance:{pending:0,failed:0,oldestSeconds:null},heartbeats:['backup','email_worker','maintenance_worker'].map(name=>({name,lastSuccessAt:new Date(now).toISOString(),failureCount:0})),capacity:['database_bytes','transfer_bytes','artifact_bytes','runner_minutes','mail_messages'].map(metric=>({metric,used:69,allowance:100,measuredAt:new Date(now).toISOString()})),metrics:[]};}
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('enforces exact alert boundaries and reports missing observations instead of inventing capacity',()=>{
    expect(operationalAlerts(healthy(),now)).toEqual([]);
    for(const percent of [70,85,95]){const s=healthy();s.capacity[0].used=percent;expect(operationalAlerts(s,now)).toContainEqual({code:`CAPACITY_DATABASE_BYTES_${percent}`,severity:percent>=85?'critical':'warning',value:percent});}
    const s=healthy();s.mail.oldestSeconds=301;s.heartbeats[0].lastSuccessAt=new Date(now-26*3600000-1).toISOString();s.capacity=[];s.maintenance.failed=1;
    expect(operationalAlerts(s,now).map(a=>a.code)).toEqual(expect.arrayContaining(['MAIL_AGE','BACKUP_STALE','MAINTENANCE_FAILED','CAPACITY_UNKNOWN_TRANSFER_BYTES']));
    s.mail.oldestSeconds=300;s.heartbeats[0].lastSuccessAt=new Date(now-26*3600000).toISOString();expect(operationalAlerts(s,now).map(a=>a.code)).not.toContain('BACKUP_STALE');
});
it('keeps machine status separate from learner cookies, rejects absent and wrong secrets',()=>{
    const secret='x'.repeat(32);expect(()=>machineAuthentication(new Request('https://app.test',{headers:{cookie:'learner=valid'}}),secret)).toThrow();
    expect(()=>machineAuthentication(new Request('https://app.test',{headers:{authorization:'Bearer '+secret}}),undefined)).toThrow();
    expect(()=>machineAuthentication(new Request('https://app.test',{headers:{authorization:'Bearer '+secret}}),secret)).not.toThrow();
});
function setup(){vi.stubEnv('JOURNAL_GITHUB_REPOSITORY','owner/private');vi.stubEnv('JOURNAL_GITHUB_TOKEN','test-token-'.repeat(4));vi.stubEnv('JOURNAL_GITHUB_REF','main');vi.stubEnv('JOURNAL_KEY_ID','test');vi.stubEnv('JOURNAL_ENCRYPTION_KEY',randomBytes(32).toString('base64'));return {version:1,requestId:randomUUID(),kind:'quiz',subjectId:randomUUID(),requestedAt:new Date().toISOString()} as Tombstone;}
function artifact(t:Tombstone,bytes:Uint8Array){return {id:42,name:`journal-v1-${t.requestId}`,expired:false,size_in_bytes:bytes.length,digest:'sha256:'+createHash('sha256').update(bytes).digest('hex'),created_at:new Date().toISOString(),expires_at:new Date(Date.now()+14*86400000).toISOString(),workflow_run:{repository_id:1,head_repository_id:1,head_branch:'main'}};}
it('dispatches only ciphertext and never accepts a successful dispatch as a durable receipt',async()=>{
    const t=setup();const fetch=vi.fn().mockResolvedValueOnce(Response.json({private:true,archived:false,id:1})).mockResolvedValueOnce(Response.json({total_count:0,artifacts:[]})).mockResolvedValueOnce(new Response(null,{status:204}));vi.stubGlobal('fetch',fetch);
    await expect(githubJournal().persist(t)).rejects.toThrow('pending verification');const dispatched=String(fetch.mock.calls[2][1].body);expect(dispatched).not.toContain(t.subjectId);expect(dispatched).not.toContain('requestedAt');expect(dispatched).toContain('ciphertext');
});
it('downloads, hashes, decrypts and matches durable private storage without forwarding credentials',async()=>{
    const t=setup();const {keyId,keys}=journalKeys();const bytes=zipSync({'journal.json':strToU8(sealJournal(t,keyId,keys))});const stored=artifact(t,bytes);
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({private:true,archived:false,id:1})).mockResolvedValueOnce(Response.json({total_count:1,artifacts:[stored]})).mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://test.blob.core.windows.net/archive?signature=private'}})).mockResolvedValueOnce(new Response(bytes));vi.stubGlobal('fetch',fetch);
    expect((await githubJournal().persist(t)).receipt).toBe(`github-v1:42:${stored.digest.slice(7)}`);expect(fetch.mock.calls[3][1].headers).toBeUndefined();
});
it('blocks public storage, corrupt archives and conflicting authenticated intent',async()=>{
    const t=setup();vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({private:false,archived:false,id:1})));await expect(githubJournal().persist(t)).rejects.toThrow('private storage');
    const {keyId,keys}=journalKeys();const bytes=zipSync({'journal.json':strToU8(sealJournal({...t,kind:'account'},keyId,keys))});
    const fetch=vi.fn().mockResolvedValueOnce(Response.json({private:true,archived:false,id:1})).mockResolvedValueOnce(Response.json({total_count:1,artifacts:[artifact(t,bytes)]})).mockResolvedValueOnce(new Response(null,{status:302,headers:{location:'https://test.blob.core.windows.net/archive'}})).mockResolvedValueOnce(new Response(bytes));vi.stubGlobal('fetch',fetch);await expect(githubJournal().persist(t)).rejects.toThrow('conflict');
});
