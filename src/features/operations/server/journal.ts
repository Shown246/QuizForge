import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { uuid } from '../../collections/domain/validation';
import { canonical } from '../../../lib/validation/canonical';

export type Tombstone = { version: 1; requestId: string; kind: 'quiz' | 'account'; subjectId: string; requestedAt: string };
export type JournalReceipt = { receipt: string; expiresAt: string };
export interface DeletionJournal { persist(tombstone: Tombstone): Promise<JournalReceipt>; cleanup(): Promise<number> }
export type RecordBody = { tombstone: Tombstone; persistedAt: string; expiresAt: string };
type Envelope = { version: 1; keyId: string; nonce: string; ciphertext: string; tag: string };
const day = 86400000;
export function validTombstone(t: Tombstone) {
    return t && Object.keys(t).sort().join(',') === 'kind,requestId,requestedAt,subjectId,version' && t.version === 1 && ['quiz','account'].includes(t.kind) && uuid.test(t.requestId) && uuid.test(t.subjectId) && typeof t.requestedAt === 'string' && Number.isFinite(Date.parse(t.requestedAt));
}
export function journalKeys() {
    const keyId = process.env.JOURNAL_KEY_ID; const key = process.env.JOURNAL_ENCRYPTION_KEY;
    if (!keyId || !/^[a-zA-Z0-9_-]{1,64}$/.test(keyId) || !key || !/^[A-Za-z0-9+/]{43}=$/.test(key) || Buffer.from(key,'base64').length !== 32) throw new Error('Invalid journal encryption configuration.');
    const keys: Record<string,string> = { ...JSON.parse(process.env.JOURNAL_PREVIOUS_KEYS ?? '{}'), [keyId]:key };
    if (Object.entries(keys).some(([id,value]) => !/^[a-zA-Z0-9_-]{1,64}$/.test(id) || typeof value !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(value))) throw new Error('Invalid journal key ring.');
    return {keyId,keys};
}
export function sealJournal(tombstone: Tombstone, keyId: string, keys: Record<string,string>): string {
    if (!validTombstone(tombstone)) throw new Error('Invalid tombstone.');
    const persistedAt = new Date().toISOString();
    const record: RecordBody = {tombstone,persistedAt,expiresAt:new Date(Date.parse(persistedAt)+14*day).toISOString()};
    const nonce=randomBytes(12); const cipher=createCipheriv('aes-256-gcm',Buffer.from(keys[keyId],'base64'),nonce);
    cipher.setAAD(Buffer.from(`quizforge:deletion:v1:${tombstone.requestId}`));
    const ciphertext=Buffer.concat([cipher.update(JSON.stringify(record),'utf8'),cipher.final()]);
    return JSON.stringify({version:1,keyId,nonce:nonce.toString('hex'),ciphertext:ciphertext.toString('hex'),tag:cipher.getAuthTag().toString('hex')} satisfies Envelope);
}
export function openJournal(raw: string, id: string, keys: Record<string,string>): RecordBody {
    if (raw.length>16384) throw new Error('Oversized journal record.');
    const e=JSON.parse(raw) as Envelope;
    if (e.version!==1 || !keys[e.keyId] || !/^[0-9a-f]{24}$/.test(e.nonce) || !/^[0-9a-f]{32}$/.test(e.tag) || !/^[0-9a-f]+$/.test(e.ciphertext)) throw new Error('Invalid journal envelope.');
    const cipher=createDecipheriv('aes-256-gcm',Buffer.from(keys[e.keyId],'base64'),Buffer.from(e.nonce,'hex'));
    cipher.setAAD(Buffer.from(`quizforge:deletion:v1:${id}`));cipher.setAuthTag(Buffer.from(e.tag,'hex'));
    const record=JSON.parse(Buffer.concat([cipher.update(Buffer.from(e.ciphertext,'hex')),cipher.final()]).toString('utf8')) as RecordBody;
    if (!validTombstone(record.tombstone) || record.tombstone.requestId!==id || !Number.isFinite(Date.parse(record.persistedAt)) || Date.parse(record.persistedAt)>Date.now()+60000 || Date.parse(record.expiresAt)-Date.parse(record.persistedAt)!==14*day) throw new Error('Invalid journal record.');
    return record;
}
function config() {
    if (process.env.DELETION_JOURNAL_ADAPTER !== 'local' || process.env.NODE_ENV === 'production') throw new Error('Independent journal adapter unavailable.');
    const directory = process.env.DELETION_JOURNAL_DIRECTORY;
    const keyId = process.env.JOURNAL_KEY_ID;
    const key = process.env.JOURNAL_ENCRYPTION_KEY;
    if (!directory || !path.isAbsolute(directory) || !keyId || !/^[a-zA-Z0-9_-]{1,64}$/.test(keyId) || !key || Buffer.from(key, 'base64').length !== 32) throw new Error('Invalid independent journal configuration.');
    const relative = path.relative(process.cwd(), path.resolve(directory));
    if (!relative || !relative.startsWith('..') && !path.isAbsolute(relative)) throw new Error('Journal must be outside the workspace and snapshots.');
    const keys: Record<string, string> = { ...JSON.parse(process.env.JOURNAL_PREVIOUS_KEYS ?? '{}'), [keyId]: key };
    return { directory, keyId, keys };
}
// Local development/test adapter only. Production must supply the independently
// verified private storage receipt adapter (OPS-04); it cannot fall back here.
export function localJournal(): DeletionJournal {
    const { directory, keyId, keys } = config();
    function decode(raw: string, id: string): RecordBody {
        const e = JSON.parse(raw) as Envelope;
        if (e.version !== 1 || !keys[e.keyId] || !/^[0-9a-f]{24}$/.test(e.nonce) || !/^[0-9a-f]{32}$/.test(e.tag) || !/^[0-9a-f]+$/.test(e.ciphertext)) throw new Error('Invalid journal envelope.');
        const cipher = createDecipheriv('aes-256-gcm', Buffer.from(keys[e.keyId], 'base64'), Buffer.from(e.nonce, 'hex'));
        cipher.setAAD(Buffer.from(`quizforge:deletion:v1:${id}`)); cipher.setAuthTag(Buffer.from(e.tag, 'hex'));
        const record = JSON.parse(Buffer.concat([cipher.update(Buffer.from(e.ciphertext, 'hex')), cipher.final()]).toString('utf8')) as RecordBody;
        if (!validTombstone(record.tombstone) || record.tombstone.requestId !== id || !Number.isFinite(Date.parse(record.persistedAt)) || !Number.isFinite(Date.parse(record.expiresAt)) || Date.parse(record.expiresAt) - Date.parse(record.persistedAt) !== 14 * day) throw new Error('Invalid journal record.');
        return record;
    }
    return {
        async persist(tombstone) {
            if (!validTombstone(tombstone)) throw new Error('Invalid tombstone.');
            await mkdir(directory, { recursive: true, mode: 0o700 });
            const filename = path.join(directory, `${tombstone.requestId}.json`);
            let previous: string | undefined;
            try { previous = await readFile(filename, 'utf8'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
            if (previous) {
                const record = decode(previous, tombstone.requestId);
                if (canonical(record.tombstone) !== canonical(tombstone)) throw new Error('Journal request conflict.');
                if (Date.parse(record.expiresAt) > Date.now() + 8 * day) return { receipt: `local-v1:${createHash('sha256').update(previous).digest('hex')}`, expiresAt: record.expiresAt };
            }
            const record: RecordBody = { tombstone, persistedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 14 * day).toISOString() };
            // Use one clock sample so the encrypted retention interval is exact.
            record.expiresAt = new Date(Date.parse(record.persistedAt) + 14 * day).toISOString();
            const nonce = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', Buffer.from(keys[keyId], 'base64'), nonce);
            cipher.setAAD(Buffer.from(`quizforge:deletion:v1:${tombstone.requestId}`));
            const ciphertext = Buffer.concat([cipher.update(JSON.stringify(record), 'utf8'), cipher.final()]);
            const envelope: Envelope = { version: 1, keyId, nonce: nonce.toString('hex'), ciphertext: ciphertext.toString('hex'), tag: cipher.getAuthTag().toString('hex') };
            const temporary = `${filename}.${randomUUID()}.tmp`;
            try {
                const handle = await open(temporary, 'wx', 0o600);
                try { await handle.writeFile(JSON.stringify(envelope), 'utf8'); await handle.sync(); } finally { await handle.close(); }
                await rename(temporary, filename);
                // Verify persisted bytes and authenticated plaintext, not a mere
                // write/dispatch acknowledgement. No plaintext file is created.
                const stored = await readFile(filename, 'utf8'); const verified = decode(stored, tombstone.requestId);
                if (JSON.stringify(verified) !== JSON.stringify(record)) throw new Error('Journal receipt could not be verified.');
                return { receipt: `local-v1:${createHash('sha256').update(stored).digest('hex')}`, expiresAt: record.expiresAt };
            } finally { await unlink(temporary).catch(() => undefined); }
        },
        async cleanup() {
            await mkdir(directory, { recursive: true, mode: 0o700 }); let removed = 0;
            const files = (await readdir(directory)).filter(f => f.endsWith('.json') && uuid.test(f.slice(0,-5)) || /^[0-9a-f-]{36}\.json\.[0-9a-f-]{36}\.tmp$/i.test(f)).sort();
            const cursorPath=path.join(directory,'.sweep-cursor');
            let cursor=''; try {cursor=await readFile(cursorPath,'utf8');} catch(error) {if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;}
            const slice=files.filter(f => f>cursor).slice(0,100);
            for (const filename of slice) {
                if (filename.endsWith('.tmp')) {const full=path.join(directory,filename); if ((await stat(full)).mtimeMs<Date.now()-day) {await unlink(full);removed++;} continue;}
                const full = path.join(directory, filename); const record = decode(await readFile(full, 'utf8'), filename.slice(0, -5));
                if (Date.parse(record.expiresAt) <= Date.now()) { await unlink(full); removed++; }
            }
            const handle=await open(cursorPath,'w',0o600); try {await handle.writeFile(slice.length===100?slice.at(-1)!:'','utf8');await handle.sync();} finally {await handle.close();}
            return removed;
        },
    };
}
