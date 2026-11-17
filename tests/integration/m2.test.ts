import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { connect } from '../../scripts/database.mjs';
import { createFixtures, removeFixtures } from '../../scripts/fixtures.mjs';
let db: Awaited<ReturnType<typeof connect>>;
let users: Awaited<ReturnType<typeof createFixtures>> = [];
const document = { schemaVersion: 1, questions: [{ text: 'à¦¬à¦¾à¦‚à¦²à¦¾ **question**\n```js\nconst x = 1;\n```', options: ['A','B'], correctAnswerIndex: 0 }] };
async function rpc(input: object, connection = db) { return (await connection.query('select public.quizforge_quizzes($1::jsonb) value', [JSON.stringify(input)])).rows[0].value; }
async function collection(name = 'M2') { return (await db.query('select public.quizforge_collections($1::jsonb) value', [JSON.stringify({ operation: 'create', name, key: randomUUID() })])).rows[0].value.data.id; }
async function rejected(input: object, code: string) {
    await db.query('savepoint rejected');
    try { await expect(rpc(input)).rejects.toHaveProperty('code', code); } finally { await db.query('rollback to savepoint rejected'); }
}
async function role(body: () => Promise<void>) {
    await db.query('begin');
    try { await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]); await body(); } finally { await db.query('rollback'); }
}
beforeAll(async () => { db = await connect(); users = await createFixtures(); });
afterAll(async () => {
    if (!db) return;
    const ids = users.map(u => u.id);
    await db.query('delete from app_private.activity_events where owner_id=any($1::uuid[])', [ids]);
    await db.query('delete from app_private.request_deduplication where owner_id=any($1::uuid[])', [ids]);
    await db.query('delete from app_private.rate_limit_buckets where subject=any($1::uuid[])', [ids]);
    await db.query('begin');
    await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=any($1::uuid[])", [ids]);
    await db.query('delete from app_private.quiz_versions where owner_id=any($1::uuid[])', [ids]);
    await db.query('delete from app_private.quizzes where owner_id=any($1::uuid[])', [ids]);
    await db.query('commit');
    await db.query('delete from app_private.collections where owner_id=any($1::uuid[])', [ids]);
    await removeFixtures(db, users); await db.end();
});
describe('M2 real caller authoring', () => {
    it('atomically saves, replays original outcomes, separates disclosure and deduplicates content-free attribution', () => role(async () => {
        const collectionId = await collection(); const importSessionId = randomUUID();
        await rpc({ operation: 'import-started', importSessionId }); await rpc({ operation: 'import-started', importSessionId });
        const input = { operation: 'create', key: randomUUID(), title: 'Original title', collectionId, document, importSessionId };
        const quiz = (await rpc(input)).data; expect(quiz.revision).toBe(1); expect(await rpc(input)).toEqual({ data: quiz });
        await rejected({ ...input, title: 'Different' }, 'PT409');
        const list = await rpc({ operation: 'list', limit: 1 }); expect(list.data[0].id).toBe(quiz.id); expect(JSON.stringify(list)).not.toContain('correctAnswerIndex');
        const detail = await rpc({ operation: 'detail', id: quiz.id }); expect(JSON.stringify(detail)).not.toContain('questions');
        const editor = await rpc({ operation: 'editor', id: quiz.id }); expect(editor.data.document).toEqual(document);
        const moved = { operation: 'patch', id: quiz.id, key: randomUUID(), expectedRevision: 1, title: 'Renamed', collectionId: await collection() };
        expect((await rpc(moved)).data.revision).toBe(2); expect((await rpc(moved)).data.revision).toBe(2);
        await rejected({ ...moved, key: randomUUID() }, 'PT409');
        expect(await rpc(input)).toEqual({ data: quiz });
        await db.query('reset role');
        const events = await db.query('select event_name,attributes,import_session_id from app_private.activity_events where owner_id=$1', [users[0].id]);
        expect(events.rows).toHaveLength(2); expect(events.rows.every(e => e.import_session_id === importSessionId)).toBe(true);
    }));
    it('keeps immutable pinned content/title, fresh IDs and no-op revisions; rolls failed saves back', () => role(async () => {
        const collectionId = await collection();
        const original = (await rpc({ operation: 'create', key: randomUUID(), title: 'Pinned title', collectionId, document })).data;
        await db.query('reset role');
        const attemptId = randomUUID();
        await db.query("insert into app_private.attempts(id,owner_id,quiz_id,quiz_version_id,mode,start_key,start_hash,title_snapshot,expires_at) values($1,$2,$3,$4,'exam',$5,repeat('a',64),'Pinned title',now()+interval '24 hours')", [attemptId, users[0].id, original.id, original.versionId, randomUUID()]);
        await db.query('set local role authenticated');
        const same = { operation: 'version', id: original.id, key: randomUUID(), expectedRevision: 1, baseVersionId: original.versionId, document: { ...document, title: 'Excluded metadata' } };
        expect((await rpc(same)).data.versionId).toBe(original.versionId); expect((await rpc(same)).data.revision).toBe(1);
        const changed = { ...same, key: randomUUID(), document: { ...document, questions: [{ ...document.questions[0], correctAnswerIndex: 1 }] } };
        const next = (await rpc(changed)).data; expect(next.versionNumber).toBe(2); expect(next.revision).toBe(2); expect(await rpc(changed)).toEqual({ data: next });
        expect((await rpc(same)).data.revision).toBe(1); // replay precedes mutable preconditions
        await rejected({ ...changed, key: randomUUID() }, 'PT409');
        await rpc({ operation: 'patch', id: original.id, key: randomUUID(), expectedRevision: 2, title: 'Future title', collectionId: await collection() });
        await rejected({ operation: 'create', key: randomUUID(), title: 'Invalid', collectionId, document: { ...document, questions: [{ ...document.questions[0], correctAnswerIndex: 2 }] } }, 'PT422');
        await rejected({ operation: 'create', key: randomUUID(), title: 'Fractional', collectionId, document: { ...document, questions: [{ ...document.questions[0], correctAnswerIndex: 0.5 }] } }, 'PT422');
        // Attribution is parsed after the quiz/version writes: failure must undo all of them.
        await rejected({ operation: 'create', key: randomUUID(), title: 'Must roll back', collectionId, document, importSessionId: 'not-a-uuid' }, 'PT422');
        await db.query('reset role');
        const versions = (await db.query('select * from app_private.quiz_versions where quiz_id=$1 order by version_number', [original.id])).rows;
        expect(versions).toHaveLength(2); expect(versions[0].questions[0].correctAnswerIndex).toBe(0); expect(versions[1].questions[0].correctAnswerIndex).toBe(1); expect(versions[0].questions[0].id).not.toBe(versions[1].questions[0].id);
        expect((await db.query('select title_snapshot,quiz_version_id from app_private.attempts where id=$1', [attemptId])).rows[0]).toEqual({ title_snapshot: 'Pinned title', quiz_version_id: original.versionId });
        expect((await db.query("select count(*)::int n from app_private.activity_events where event_name='quiz_saved' and owner_id=$1", [users[0].id])).rows[0].n).toBe(1);
        expect((await db.query('select count(*)::int n from app_private.quizzes where owner_id=$1', [users[0].id])).rows[0].n).toBe(1);
    }));
    it('rejects foreign references, unavailable quizzes, unknown fields and unverified callers directly', () => role(async () => {
        const collectionId = await collection(); const input = { operation: 'create', key: randomUUID(), title: 'Private', collectionId, document }; const quiz = (await rpc(input)).data;
        await rejected({ ...input, ownerId: users[1].id }, 'PT422');
        await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[1].id })]);
        for (const operation of ['detail','editor']) await rejected({ operation, id: quiz.id }, 'PT404');
        await rejected(input, 'PT404');
        await rejected({ ...input, key: randomUUID() }, 'PT404');
        await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[2].id })]);
        await rejected({ operation: 'list' }, 'PT403');
        await db.query('reset role'); await db.query("update app_private.quizzes set status='deleting' where id=$1", [quiz.id]); await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]);
        for (const operation of ['detail','editor']) await rejected({ operation, id: quiz.id }, 'PT404');
    }));
    it('serializes matching creates and competing content saves on separate committed connections', async () => {
        await db.query('begin'); await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]); const collectionId = await collection(); await db.query('commit');
        const connections = await Promise.all([connect(), connect()]);
        try {
            const run = async (connection: typeof db, input: object) => { await connection.query('begin'); try { await connection.query('set local role authenticated'); await connection.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]); const result = await rpc(input, connection); await connection.query('commit'); return result; } catch (error) { await connection.query('rollback'); throw error; } };
            const input = { operation: 'create', key: randomUUID(), title: 'Race', collectionId, document };
            const creates = await Promise.all(connections.map(c => run(c, input))); expect(creates[0]).toEqual(creates[1]); const quiz = creates[0].data;
            const outcomes = await Promise.allSettled(connections.map((c, i) => run(c, { operation: 'version', id: quiz.id, key: randomUUID(), expectedRevision: 1, baseVersionId: quiz.versionId, document: { ...document, questions: [{ ...document.questions[0], text: `Revision ${i}` }] } })));
            expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1); const rejected = outcomes.find(o => o.status === 'rejected') as PromiseRejectedResult; expect(rejected.reason.code).toBe('PT409');
        } finally { await Promise.all(connections.map(c => c.end())); }
    });
    it('serializes a move against empty destination deletion without losing membership', async () => {
        await db.query('begin'); await db.query('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]);
        const source = await collection(); const destination = await collection();
        const quiz = (await rpc({ operation: 'create', key: randomUUID(), title: 'Move race', collectionId: source, document })).data; await db.query('commit');
        const connections = await Promise.all([connect(), connect()]);
        try {
            const operations = [
                { sql: 'select public.quizforge_quizzes($1::jsonb) value', input: { operation: 'patch', id: quiz.id, key: randomUUID(), expectedRevision: 1, collectionId: destination } },
                { sql: 'select public.quizforge_collections($1::jsonb) value', input: { operation: 'delete', id: destination, key: randomUUID(), expectedRevision: 1 } }
            ];
            const outcomes = await Promise.allSettled(connections.map(async (c, i) => {
                await c.query('begin');
                try { await c.query('set local role authenticated'); await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: users[0].id })]); const value = (await c.query(operations[i].sql, [JSON.stringify(operations[i].input)])).rows[0].value; await c.query('commit'); return value; }
                catch (error) { await c.query('rollback'); throw error; }
            }));
            const row = (await db.query('select collection_id from app_private.quizzes where id=$1', [quiz.id])).rows[0];
            const exists = (await db.query('select id from app_private.collections where id=$1', [destination])).rowCount;
            if (row.collection_id === destination) { expect(exists).toBe(1); expect((outcomes[1] as PromiseFulfilledResult<{ error: string }>).value.error).toBe('COLLECTION_NOT_EMPTY'); }
            else { expect(row.collection_id).toBe(source); expect(exists).toBe(0); expect((outcomes[0] as PromiseRejectedResult).reason.code).toBe('PT404'); }
        } finally { await Promise.all(connections.map(c => c.end())); }
    });
});
