import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
vi.mock('server-only',()=>({}));
import { localJournal, type Tombstone } from '../../src/features/operations/server/journal';
import { percentage } from '../../src/features/progress/contracts/progress';
let directory: string | undefined;
afterEach(async () => {vi.useRealTimers();vi.unstubAllEnvs();if(directory) {if(path.dirname(path.resolve(directory))!==path.resolve(tmpdir()) || !path.basename(directory).startsWith('quizforge-journal-')) throw new Error('Unexpected temporary journal path.');await rm(directory,{recursive:true,force:true});}directory=undefined;});
async function setup() {
    directory=await mkdtemp(path.join(tmpdir(),'quizforge-journal-'));
    vi.stubEnv('DELETION_JOURNAL_ADAPTER','local');vi.stubEnv('DELETION_JOURNAL_DIRECTORY',directory);vi.stubEnv('JOURNAL_KEY_ID','test-v1');vi.stubEnv('JOURNAL_ENCRYPTION_KEY',randomBytes(32).toString('base64'));
    return {version:1,requestId:randomUUID(),kind:'quiz',subjectId:randomUUID(),requestedAt:new Date().toISOString()} as Tombstone;
}
it('persists encrypted-only tombstones, verifies durable stable receipts after reopening and deduplicates object order',async () => {
    const tombstone=await setup();const first=await localJournal().persist(tombstone);expect(first.receipt).toMatch(/^local-v1:[0-9a-f]{64}$/);
    expect(await localJournal().persist({...tombstone})).toEqual(first);
    expect(await localJournal().persist({kind:tombstone.kind,subjectId:tombstone.subjectId,requestedAt:tombstone.requestedAt,requestId:tombstone.requestId,version:1})).toEqual(first);
    const raw=await readFile(path.join(directory!,`${tombstone.requestId}.json`),'utf8');expect(raw).not.toContain(tombstone.subjectId);expect(raw).not.toContain('requestedAt');
    await expect(localJournal().persist({...tombstone,kind:'account'})).rejects.toThrow('conflict');
    await expect(localJournal().persist({...tombstone,email:'private@example.invalid'} as Tombstone)).rejects.toThrow('Invalid tombstone');
});
it('never accepts a corrupted or ambiguously persisted journal; retains fourteen days and renews old receipts before purge',async () => {
    const tombstone=await setup();const journal=localJournal();await journal.persist(tombstone);
    vi.useFakeTimers();vi.setSystemTime(Date.now()+7*86400000);expect(await journal.cleanup()).toBe(0);const renewed=await journal.persist(tombstone);expect(Date.parse(renewed.expiresAt)).toBe(Date.now()+14*86400000);
    vi.setSystemTime(Date.now()+14*86400000);expect(await journal.cleanup()).toBe(1);expect((await readdir(directory!)).filter(f=>f.endsWith('.json'))).toHaveLength(0);
    await journal.persist(tombstone);const filename=path.join(directory!,`${tombstone.requestId}.json`);const value=JSON.parse(await readFile(filename,'utf8'));value.tag='0'.repeat(32);await writeFile(filename,JSON.stringify(value));await expect(journal.persist(tombstone)).rejects.toThrow();
});
it('requires a separate valid journal configuration and formats null and exact means',async () => {
    await setup();vi.stubEnv('DELETION_JOURNAL_DIRECTORY',process.cwd());expect(()=>localJournal()).toThrow('outside');vi.stubEnv('NODE_ENV','production');expect(()=>localJournal()).toThrow('unavailable');
    expect(percentage(null)).toBe('â€”');expect(percentage(0)).toBe('0%');expect(percentage((100+100/9)/2)).toBe('55.6%');
});
