import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID, randomBytes } from 'node:crypto';
import { Webhook } from 'standardwebhooks';
import { SMTPServer } from 'smtp-server';
import { connect } from '../../scripts/database.mjs';
import { admin, createFixtures, removeFixtures } from '../../scripts/fixtures.mjs';
import { enqueueHook } from '../../src/features/email/server/hook';
import { deliverBatch } from '../../src/features/email/server/worker';
import { decryptPayload } from '../../src/lib/email/crypto';
import { sendMail } from '../../src/lib/email/transport';
import type { MailPayload } from '../../src/lib/email/template';

let db: Awaited<ReturnType<typeof connect>>;
let users: Awaited<ReturnType<typeof createFixtures>> = [];
const eventIds: string[] = [];
const messages: string[] = [];
let rejectSmtp = false;
type ClaimedJob = { id: string; lease: string; eventId: string; digest: string; ciphertext: string; keyId: string; nonce: string; tag: string };
const server = new SMTPServer({ authOptional: true, disabledCommands: ['AUTH', 'STARTTLS'], logger: false, onData(stream, _session, callback) {
    const chunks: Buffer[] = []; stream.on('data', chunk => chunks.push(chunk)); stream.on('end', () => { if (rejectSmtp) { const error = Object.assign(new Error('Temporary capture failure.'), { responseCode: 451 }); callback(error); return; } messages.push(Buffer.concat(chunks).toString()); callback(); });
} });
async function role(id: string, body: () => Promise<void>) {
    await db.query('begin');
    try { await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: id })]); await body(); }
    finally { await db.query('rollback'); }
}
async function collection(input: object) { return (await db.query('select public.quizforge_collections($1::jsonb) as value', [JSON.stringify(input)])).rows[0].value; }
async function rejects(input: object, code: string) {
    await db.query('savepoint rejected');
    try { let actual = ''; try { await collection(input); } catch (error) { actual = (error as { code: string }).code; } expect(actual).toBe(code); }
    finally { await db.query('rollback to savepoint rejected'); }
}
beforeAll(async () => {
    process.env.EMAIL_TRANSPORT = 'capture';
    // Test secrets never replace the app's configured signing/encryption secrets.
    process.env.AUTH_EMAIL_HOOK_SECRET = 'v1,whsec_' + randomBytes(32).toString('base64');
    db = await connect(); users = await createFixtures();
    await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(2525, '127.0.0.1', resolve); });
});
afterAll(async () => {
    await new Promise<void>(resolve => server.close(resolve));
    if (db) {
        await db.query('delete from app_private.email_send_reservations where job_id in (select id from app_private.email_outbox where event_id=any($1))', [eventIds]);
        await db.query('delete from app_private.email_outbox where event_id=any($1)', [eventIds]);
        await db.query('delete from app_private.request_deduplication where owner_id=any($1::uuid[])', [users.map(user => user.id)]);
        await db.query('delete from app_private.rate_limit_buckets where subject=any($1::uuid[])', [users.map(user => user.id)]);
        await db.query('delete from app_private.collections where owner_id=any($1::uuid[])', [users.map(user => user.id)]);
        await removeFixtures(db, users); await db.end();
    }
});
describe('real collection boundaries', () => {
    it('creates, replays, paginates, detects conflicts and deletes without exposing another owner', async () => {
        await role(users[0].id, async () => {
            const key = randomUUID(); const input = { operation: 'create', key, name: 'à¦¬à¦¾à¦‚à¦²à¦¾ ðŸ§ ', description: 'Private collection' };
            const created = await collection(input); expect(created.data.revision).toBe(1);
            expect((await collection(input)).data.id === created.data.id).toBe(true);
            await rejects({ ...input, name: 'changed' }, 'PT409');
            await rejects({ ...input, key: randomUUID(), name: ' ' }, 'PT422');
            await rejects({ ...input, key: randomUUID(), owner_id: users[1].id }, 'PT422');
            for (let n = 0; n < 3; n++) await collection({ operation: 'create', key: randomUUID(), name: 'Duplicate names allowed' });
            const first = await collection({ operation: 'list', limit: 2 });
            const second = await collection({ operation: 'list', limit: 2, cursor: first.pageInfo.nextCursor });
            expect(new Set([...first.data, ...second.data].map(item => item.id)).size).toBe(4);
            const edit = { operation: 'patch', id: created.data.id, key: randomUUID(), name: 'Renamed', description: '', expectedRevision: 1 };
            expect((await collection(edit)).data.revision).toBe(2);
            expect((await collection(edit)).data.revision).toBe(2);
            expect((await collection(input)).data.revision).toBe(1);
            await rejects({ ...edit, key: randomUUID() }, 'PT409');
            await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[1].id })]);
            await rejects({ operation: 'detail', id: created.data.id }, 'PT404');
            await rejects({ ...edit, key: randomUUID(), expectedRevision: 2 }, 'PT404');
            await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]);
            const deletion = { operation: 'delete', key: randomUUID(), id: created.data.id, expectedRevision: 2 };
            expect((await collection(deletion)).deleted).toBe(true);
            expect((await collection(deletion)).deleted).toBe(true);
        });
    });
    it('serializes concurrent matching creates using caller JWT roles', async () => {
        const connections = await Promise.all([connect(), connect()]); const key = randomUUID();
        try {
            const results = await Promise.all(connections.map(async connection => {
                await connection.query('begin'); await connection.query('set local role authenticated'); await connection.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]);
                const result = await connection.query('select public.quizforge_collections($1) as value', [JSON.stringify({ operation: 'create', key, name: 'Concurrent' })]); await connection.query('commit'); return result.rows[0].value.data.id;
            }));
            expect(results[0] === results[1]).toBe(true);
        } finally { await Promise.all(connections.map(connection => connection.end())); }
    });
    it('keeps deleting quizzes in the emptiness guard and projects no answer keys', async () => {
        const collectionId = randomUUID(), quizId = randomUUID(), versionId = randomUUID();
        await db.query('begin');
        try {
            await db.query("insert into app_private.collections(id,owner_id,name,create_key,create_hash) values($1,$2,'Occupied',$3,repeat('a',64))", [collectionId, users[0].id, randomUUID()]);
            await db.query("insert into app_private.quizzes(id,owner_id,collection_id,title,current_version_id,create_key,create_hash) values($1,$2,$3,'Private quiz',$4,$5,repeat('a',64))", [quizId, users[0].id, collectionId, versionId, randomUUID()]);
            const questions = JSON.stringify([{ id: randomUUID(), text: 'Private question', options: ['A', 'B'], correctAnswerIndex: 1 }]);
            await db.query("insert into app_private.quiz_versions(id,quiz_id,owner_id,version_number,schema_version,questions,question_count,content_hash) values($1,$2,$3,1,1,$4,1,app_private.digest('content',app_private.content_payload($4)))", [versionId, quizId, users[0].id, questions]);
            await db.query('set constraints all immediate');
            await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]);
            const input = { operation: 'delete', id: collectionId, key: randomUUID(), expectedRevision: 1 };
            expect((await collection(input)).error).toBe('COLLECTION_NOT_EMPTY');
            const projection = (await db.query('select public.quizforge_collection_quizzes($1) as value', [JSON.stringify({ id: collectionId })])).rows[0].value;
            expect(projection.data.length).toBe(1); expect(JSON.stringify(projection).includes('correctAnswerIndex')).toBe(false); expect(JSON.stringify(projection).includes('Private question')).toBe(false);
            await db.query('reset role'); await db.query("update app_private.quizzes set status='deleting' where id=$1", [quizId]); await db.query('set local role authenticated');
            expect((await collection({ ...input, key: randomUUID() })).error).toBe('DELETION_PENDING');
        } finally { await db.query('rollback'); }
    });
    it('recovery session blocking applies directly to learner RPCs', async () => {
        await role(users[0].id, async () => {
            await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id, session_id: randomUUID() })]);
            await db.query('select public.quizforge_mark_recovery()');
            await rejects({ operation: 'list' }, 'PT403');
        });
    });
    it('serializes membership creation against empty collection deletion', async () => {
        const collectionId = randomUUID(), quizId = randomUUID(), versionId = randomUUID();
        await db.query("insert into app_private.collections(id,owner_id,name,create_key,create_hash) values($1,$2,'Race',$3,repeat('a',64))", [collectionId, users[0].id, randomUUID()]);
        const connections = await Promise.all([connect(), connect()]);
        try {
            const run = async (index: number, body: (connection: typeof db) => Promise<string>) => {
                const connection = connections[index]; await connection.query('begin');
                try { await connection.query('set local role quizforge_learner'); await connection.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]); const result = await body(connection); await connection.query('commit'); return result; }
                catch (error) { await connection.query('rollback'); return (error as { code: string }).code; }
            };
            const results = await Promise.all([
                run(0, async connection => { const result = (await connection.query('select public.quizforge_collections($1) as value', [JSON.stringify({ operation: 'delete', id: collectionId, expectedRevision: 1, key: randomUUID() })])).rows[0].value; return result.deleted ? 'deleted' : result.error; }),
                run(1, async connection => {
                    await connection.query('select app_private.lock_resources(array[$1::uuid])', [collectionId]);
                    await connection.query("insert into app_private.quizzes(id,owner_id,collection_id,title,current_version_id,create_key,create_hash) values($1,$2,$3,'Race quiz',$4,$5,repeat('a',64))", [quizId, users[0].id, collectionId, versionId, randomUUID()]);
                    const questions = JSON.stringify([{ id: randomUUID(), text: 'Question', options: ['A', 'B'], correctAnswerIndex: 0 }]);
                    await connection.query("insert into app_private.quiz_versions(id,quiz_id,owner_id,version_number,schema_version,questions,question_count,content_hash) values($1,$2,$3,1,1,$4,1,app_private.digest('content',app_private.content_payload($4)))", [versionId, quizId, users[0].id, questions]); return 'created';
                }),
            ]);
            expect((results[0] === 'deleted' && results[1] === '23503') || (results[0] === 'COLLECTION_NOT_EMPTY' && results[1] === 'created')).toBe(true);
        } finally {
            await Promise.all(connections.map(connection => connection.end()));
            await db.query("update app_private.quizzes set status='deleting',current_version_id=null where id=$1", [quizId]); await db.query('delete from app_private.quiz_versions where id=$1', [versionId]); await db.query('delete from app_private.quizzes where id=$1', [quizId]); await db.query('delete from app_private.collections where id=$1', [collectionId]);
        }
    });
});
async function signedEvent(type: 'signup' | 'recovery', index: number) {
    const link = await admin().auth.admin.generateLink(type === 'signup' ? { type: 'signup', email: users[index].email!, password: randomUUID() + 'Aa1!' } : { type: 'recovery', email: users[index].email! });
    expect(link.error === null).toBe(true);
    if (link.error || !link.data.properties) throw new Error('Synthetic Auth link unavailable.');
    const tokenHash = link.data.properties.hashed_token;
    const eventId = randomUUID(); eventIds.push(eventId);
    const raw = Buffer.from(JSON.stringify({ user: { id: users[index].id, email: users[index].email }, email_data: { email_action_type: type, token_hash: tokenHash, redirect_to: 'https://unapproved.invalid' } }));
    const date = new Date(); const webhook = new Webhook(process.env.AUTH_EMAIL_HOOK_SECRET!.replace('v1,whsec_', ''));
    const headers = new Headers({ 'webhook-id': eventId, 'webhook-timestamp': Math.floor(date.getTime() / 1000).toString(), 'webhook-signature': webhook.sign(eventId, date, raw) });
    return { raw, headers, eventId, tokenHash };
}
describe('signed hook, real queue and local SMTP', () => {
    it('rejects forged and stale hooks, deduplicates durable encrypted payload and rejects changed replay', async () => {
        const event = await signedEvent('recovery', 0);
        const forged = new Headers(event.headers); forged.set('webhook-signature', 'v1,forged');
        await expect(enqueueHook(event.raw, forged)).rejects.toMatchObject({ status: 403 });
        const stale = new Headers(event.headers); stale.set('webhook-timestamp', '1000000000');
        await expect(enqueueHook(event.raw, stale)).rejects.toMatchObject({ status: 403 });
        await enqueueHook(event.raw, event.headers); await enqueueHook(event.raw, event.headers);
        const stored = await db.query('select * from app_private.email_outbox where event_id=$1', [event.eventId]);
        expect(stored.rowCount).toBe(1); expect(stored.rows[0].ciphertext.includes(Buffer.from(event.tokenHash))).toBe(false);
        const changed = Buffer.from(event.raw.toString().replace('unapproved.invalid', 'changed.invalid'));
        const headers = new Headers(event.headers); headers.set('webhook-signature', new Webhook(process.env.AUTH_EMAIL_HOOK_SECRET!.replace('v1,whsec_', '')).sign(event.eventId, new Date(Number(headers.get('webhook-timestamp')) * 1000), changed));
        await expect(enqueueHook(changed, headers)).rejects.toMatchObject({ status: 409 });
        await deliverBatch();
        expect(messages.length).toBe(1); expect(messages[0].includes('unapproved.invalid')).toBe(false);
        const finished = (await db.query('select state,ciphertext,auth_tag from app_private.email_outbox where event_id=$1', [event.eventId])).rows[0];
        expect(finished.state).toBe('sent'); expect(finished.ciphertext).toBeNull(); expect(finished.auth_tag).toBeNull();
    });
    it('leases exclude competitors, expired leases recover and stale workers cannot finish', async () => {
        const event = await signedEvent('recovery', 1); await enqueueHook(event.raw, event.headers);
        const first = ((await admin().rpc('quizforge_mail_claim')).data as ClaimedJob[]).find(job => job.eventId === event.eventId)!;
        expect(!!first).toBe(true);
        const second = (await admin().rpc('quizforge_mail_claim')).data as ClaimedJob[];
        expect(second.some(job => job.id === first.id)).toBe(false);
        await db.query("update app_private.email_outbox set created_at=now()-interval '1 minute',lease_until=now()-interval '1 second' where id=$1", [first.id]);
        const reclaimed = ((await admin().rpc('quizforge_mail_claim')).data as ClaimedJob[]).find(job => job.id === first.id)!;
        expect(reclaimed.lease !== first.lease).toBe(true);
        const stale = await admin().rpc('quizforge_mail', { input: { operation: 'finish', id: first.id, lease: first.lease, outcome: 'sent' } });
        expect(stale.data.state).toBe('stale');
        const decrypted = decryptPayload(reclaimed, `${reclaimed.eventId}:${reclaimed.digest}`) as MailPayload;
        const prepared = await admin().rpc('quizforge_mail', { input: { operation: 'prepare', id: first.id, lease: reclaimed.lease, tokenHash: decrypted.tokenHash } });
        expect(prepared.data.state).toBe('ready');
        // Simulate SMTP acceptance followed by process death before finalization.
        const before = messages.length; await sendMail(decrypted, first.id);
        await db.query("update app_private.email_outbox set created_at=now()-interval '1 minute',lease_until=now()-interval '1 second' where id=$1", [first.id]);
        await deliverBatch();
        expect((await db.query('select state,attempts from app_private.email_outbox where id=$1', [first.id])).rows[0]).toMatchObject({ state: 'sent', attempts: 2 });
        expect(messages.length).toBe(before + 2); expect(messages.at(-1)?.includes(`<${first.id}@quizforge.invalid>`)).toBe(true); expect(messages.at(-2)?.includes(`<${first.id}@quizforge.invalid>`)).toBe(true);
    });
    it('expires near-expiry tokens and erases encrypted payload', async () => {
        const event = await signedEvent('recovery', 0); await enqueueHook(event.raw, event.headers);
        await db.query("update app_private.email_outbox set expires_at=now()+interval '4 minutes' where event_id=$1", [event.eventId]);
        await deliverBatch();
        const row = (await db.query('select state,ciphertext from app_private.email_outbox where event_id=$1', [event.eventId])).rows[0];
        expect(row).toMatchObject({ state: 'expired', ciphertext: null });
    });
    it('retries transient SMTP failures with a bounded attempt schedule', async () => {
        const event = await signedEvent('recovery', 0); await enqueueHook(event.raw, event.headers);
        rejectSmtp = true;
        try { await deliverBatch(); } finally { rejectSmtp = false; }
        const row = (await db.query('select state,attempts,next_attempt_at>now() as deferred from app_private.email_outbox where event_id=$1', [event.eventId])).rows[0];
        expect(row).toMatchObject({ state: 'pending', attempts: 1, deferred: true });
        await db.query('update app_private.email_outbox set next_attempt_at=now() where event_id=$1', [event.eventId]);
        await deliverBatch();
        expect((await db.query('select state,attempts from app_private.email_outbox where event_id=$1', [event.eventId])).rows[0]).toMatchObject({ state: 'sent', attempts: 2 });
    });
    it('reserves rolling budget atomically and defers capacity without sending', async () => {
        const event = await signedEvent('recovery', 1); await enqueueHook(event.raw, event.headers);
        await db.query('begin');
        try {
            await db.query('set local role quizforge_operator');
            const jobs = (await db.query('select public.quizforge_mail_claim() as value')).rows[0].value as ClaimedJob[];
            const job = jobs.find(item => item.eventId === event.eventId)!; expect(!!job).toBe(true);
            await db.query('insert into app_private.email_send_reservations(job_id) select $1 from generate_series(1,400)', [job.id]);
            const result = (await db.query('select public.quizforge_mail($1) as value', [JSON.stringify({ operation: 'prepare', id: job.id, lease: job.lease, tokenHash: event.tokenHash })])).rows[0].value;
            expect(result.state).toBe('budget_limited');
            expect((await db.query('select attempts from app_private.email_outbox where id=$1', [job.id])).rows[0].attempts).toBe(0);
        } finally { await db.query('rollback'); }
        await deliverBatch();
    });
    it('keeps Auth visibility failures retryable and cancels obsolete signup jobs', async () => {
        const event = await signedEvent('recovery', 0);
        const eventId = randomUUID(); eventIds.push(eventId);
        const missing = Buffer.from(event.raw.toString().replace(users[0].id, randomUUID()));
        const date = new Date(); const signer = new Webhook(process.env.AUTH_EMAIL_HOOK_SECRET!.replace('v1,whsec_', ''));
        const headers = new Headers({ 'webhook-id': eventId, 'webhook-timestamp': Math.floor(date.getTime()/1000).toString(), 'webhook-signature': signer.sign(eventId, date, missing) });
        await enqueueHook(missing, headers); await deliverBatch();
        expect((await db.query('select state,attempts from app_private.email_outbox where event_id=$1', [eventId])).rows[0]).toMatchObject({ state: 'pending', attempts: 0 });
        const obsoleteId = randomUUID(); eventIds.push(obsoleteId);
        const obsolete = Buffer.from(event.raw.toString().replace('"recovery"', '"signup"'));
        headers.set('webhook-id', obsoleteId); headers.set('webhook-signature', signer.sign(obsoleteId, date, obsolete));
        await enqueueHook(obsolete, headers); await deliverBatch();
        expect((await db.query('select state,ciphertext from app_private.email_outbox where event_id=$1', [obsoleteId])).rows[0]).toMatchObject({ state: 'cancelled', ciphertext: null });
    });
    it('caps SMTP attempts and erases payload after final failure', async () => {
        const event = await signedEvent('recovery', 1); await enqueueHook(event.raw, event.headers); rejectSmtp = true;
        try {
            for (let attempt = 0; attempt < 3; attempt++) { await db.query('update app_private.email_outbox set next_attempt_at=now() where event_id=$1', [event.eventId]); await deliverBatch(); }
        } finally { rejectSmtp = false; }
        expect((await db.query('select state,attempts,ciphertext from app_private.email_outbox where event_id=$1', [event.eventId])).rows[0]).toMatchObject({ state: 'failed', attempts: 3, ciphertext: null });
    });
});
