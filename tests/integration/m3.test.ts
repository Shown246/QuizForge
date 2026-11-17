import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { connect } from '../../scripts/database.mjs';
import { createFixtures, removeFixtures } from '../../scripts/fixtures.mjs';
import { digest } from '../../src/lib/validation/canonical';
type DB = Awaited<ReturnType<typeof connect>>;
let db: DB; let users: Awaited<ReturnType<typeof createFixtures>> = [];
const document = { schemaVersion: 1, questions: Array.from({ length: 5 }, (_, i) => ({ text: `Pinned question ${i + 1}`, options: ['A','B','C'], correctAnswerIndex: i % 2, ...(i === 0 ? { explanation: 'PRIVATE EXPLANATION SENTINEL' } : {}) })) };
async function rpc(input: object, c = db) { return (await c.query('select public.quizforge_attempts($1::jsonb) value', [JSON.stringify(input)])).rows[0].value; }
async function quizzes(input: object) { return (await db.query('select public.quizforge_quizzes($1::jsonb) value', [JSON.stringify(input)])).rows[0].value.data; }
async function claims(c = db, owner = users[0].id) { await c.query('set local role authenticated'); await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: owner, role: 'authenticated' })]); }
async function transaction<T>(body: () => Promise<T>) { await db.query('begin'); try { await claims(); return await body(); } finally { await db.query('rollback'); } }
async function seed() {
    const collectionId = (await db.query('select public.quizforge_collections($1::jsonb) value', [JSON.stringify({ operation: 'create', key: randomUUID(), name: 'M3' })])).rows[0].value.data.id;
    return quizzes({ operation: 'create', title: 'Historical title', collectionId, key: randomUUID(), document });
}
async function start(quiz: { id: string; versionId: string }, mode = 'practice', c = db) { return rpc({ operation: 'start', id: quiz.id, mode, expectedVersionId: quiz.versionId, key: randomUUID() }, c); }
function submission(read: { data: { id: string; questions: { id: string }[] } }, choices: (number | null)[] = [0,1,1,null,null]) { return { operation: 'submit', id: read.data.id, answers: read.data.questions.map((q, i) => ({ questionId: q.id, selectedOptionIndex: choices[i] })), confirmUnanswered: true }; }
async function rejected(input: object, message: string) {
    await db.query('savepoint rejected'); try { await expect(rpc(input)).rejects.toMatchObject({ message }); } finally { await db.query('rollback to savepoint rejected'); }
}
async function concurrent(inputs: object[]) {
    const connections = await Promise.all(inputs.map(() => connect()));
    try { return await Promise.allSettled(connections.map(async (c, i) => { await c.query('begin'); try { await claims(c); const result = await rpc(inputs[i], c); await c.query('commit'); return result; } catch (error) { await c.query('rollback'); throw error; } })); }
    finally { await Promise.all(connections.map(c => c.end())); }
}
beforeAll(async () => { db = await connect(); users = await createFixtures(); });
afterAll(async () => {
    if (!db) return; const ids = users.map(u => u.id);
    try {
        await db.query('delete from app_private.activity_events where owner_id=any($1::uuid[])', [ids]);
        await db.query('delete from app_private.attempt_answers where owner_id=any($1::uuid[])', [ids]);
        await db.query('delete from app_private.attempts where owner_id=any($1::uuid[])', [ids]);
        await db.query('delete from app_private.request_deduplication where owner_id=any($1::uuid[])', [ids]);
        await db.query('delete from app_private.rate_limit_buckets where subject=any($1::uuid[])', [ids]);
        await db.query('begin'); await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=any($1::uuid[])", [ids]);
        await db.query('delete from app_private.quiz_versions where owner_id=any($1::uuid[])', [ids]); await db.query('delete from app_private.quizzes where owner_id=any($1::uuid[])', [ids]); await db.query('commit');
        await db.query('delete from app_private.collections where owner_id=any($1::uuid[])', [ids]); await removeFixtures(db, users);
    } finally { await db.end(); }
});
describe('M3 authoritative attempt operations', () => {
    it('pins starts, replays before mutable version checks and positively projects safe payloads', () => transaction(async () => {
        const quiz = await seed(); const input = { operation: 'start', id: quiz.id, mode: 'practice', expectedVersionId: quiz.versionId, key: randomUUID() };
        const read = await rpc(input); expect(read.data.versionId).toBe(quiz.versionId); expect(read.checked).toEqual([]);
        expect(Object.keys(read.data.questions[0]).sort()).toEqual(['id','options','position','text']);
        expect(JSON.stringify(read)).not.toMatch(/correctAnswerIndex|explanation|isCorrect|SENTINEL/);
        const next = await quizzes({ operation: 'version', id: quiz.id, key: randomUUID(), expectedRevision: 1, baseVersionId: quiz.versionId, document: { ...document, questions: document.questions.map(q => ({ ...q, correctAnswerIndex: 2 })) } });
        await quizzes({ operation: 'patch', id: quiz.id, key: randomUUID(), expectedRevision: 2, title: 'Future title' });
        expect(await rpc(input)).toEqual(read);
        await rejected({ ...input, key: randomUUID() }, 'QUIZ_UPDATED');
        await rejected({ ...input, mode: 'exam' }, 'IDEMPOTENCY_CONFLICT');
        expect((await start(next, 'exam')).data.title).toBe('Future title');
        await db.query('reset role'); expect((await db.query("select count(*)::int n from app_private.activity_events where event_name='attempt_started' and owner_id=$1", [users[0].id])).rows[0].n).toBe(2);
    }));
    it('locks Practice choices only after a successful check and never offers Exam feedback', () => transaction(async () => {
        const quiz = await seed(); const read = await start(quiz); const check = { operation: 'check', id: read.data.id, questionId: read.data.questions[0].id, selectedOptionIndex: 0 };
        await rejected({ ...check, selectedOptionIndex: 3 }, 'INVALID_ANSWER');
        await rejected({ ...check, selectedOptionIndex: 0.5 }, 'INVALID_ANSWER');
        await rejected({ ...check, selectedOptionIndex: '0' }, 'INVALID_ANSWER');
        expect((await rpc({ operation: 'read', id: read.data.id })).checked).toEqual([]);
        const feedback = await rpc(check); expect(feedback.data.isCorrect).toBe(true); expect(feedback.data.explanation).toContain('SENTINEL'); expect(await rpc(check)).toEqual(feedback);
        expect((await rpc({ ...check, selectedOptionIndex: 1 })).error).toBe('ANSWER_LOCKED');
        const restored = await rpc({ operation: 'read', id: read.data.id }); expect(restored.checked).toEqual([feedback.data]); expect(Object.keys(restored.data.questions[0]).sort()).toEqual(['id','options','position','text']);
        const exam = await start(quiz, 'exam'); expect(exam).not.toHaveProperty('checked'); expect(JSON.stringify(exam)).not.toMatch(/correctAnswerIndex|explanation|isCorrect/);
        await rejected({ ...check, id: exam.data.id }, 'CHECK_NOT_ALLOWED'); await rejected({ operation: 'results', id: exam.data.id }, 'NOT_COMPLETED');
    }));
    it('validates full answers, confirms nulls, scores unchecked choices and freezes pinned outcomes', () => transaction(async () => {
        const quiz = await seed(); const read = await start(quiz); const input = submission(read);
        const q = read.data.questions[0].id;
        for (const answers of [input.answers.slice(1), [...input.answers.slice(0,4), input.answers[0]], input.answers.map((a,i) => i ? a : { ...a, questionId: randomUUID() }), input.answers.map((a,i) => i ? a : { ...a, selectedOptionIndex: 3 }), input.answers.map((a,i) => i ? a : { ...a, selectedOptionIndex: 0.1 })]) await rejected({ ...input, answers }, 'INVALID_ANSWER');
        await rejected({ ...input, score: 100 }, 'INVALID_CONTENT');
        for (const answers of [null, {}, 'answers', input.answers.map((a,i) => i ? a : { questionId: a.questionId }), input.answers.map((a,i) => i ? a : { ...a, isCorrect: true }), input.answers.map((a,i) => i ? a : { ...a, selectedOptionIndex: '0' })]) await rejected({ ...input, answers }, 'INVALID_ANSWER');
        expect(await rpc({ ...input, confirmUnanswered: false })).toMatchObject({ error: 'UNANSWERED_CONFIRMATION_REQUIRED', details: { unansweredCount: 2 } });
        await rpc({ operation: 'check', id: read.data.id, questionId: q, selectedOptionIndex: 0 });
        expect((await rpc({ ...input, answers: input.answers.map((a,i) => i ? a : { ...a, selectedOptionIndex: 1 }) })).error).toBe('ANSWER_LOCKED');
        const result = await rpc(input); expect(result.data).toMatchObject({ correctCount: 2, incorrectCount: 1, unansweredCount: 2, totalCount: 5, scoringVersion: 1, status: 'completed' });
        expect(await rpc({ ...input, answers: [...input.answers].reverse(), confirmUnanswered: false })).toEqual(result);
        await rejected({ ...input, answers: input.answers.map((a,i) => i ? a : { ...a, selectedOptionIndex: 1 }) }, 'ATTEMPT_ALREADY_COMPLETED');
        const review = await rpc({ operation: 'results', id: read.data.id });
        await quizzes({ operation: 'version', id: quiz.id, key: randomUUID(), expectedRevision: 1, baseVersionId: quiz.versionId, document: { ...document, questions: document.questions.map(q => ({ ...q, text: 'Future question', correctAnswerIndex: 2 })) } });
        await quizzes({ operation: 'patch', id: quiz.id, key: randomUUID(), expectedRevision: 2, title: 'Future title' });
        expect(await rpc({ operation: 'results', id: read.data.id })).toEqual(review); expect(review.data.questions[0].text).toBe('Pinned question 1'); expect(review.data.title).toBe('Historical title');
        expect((await rpc({ operation: 'read', id: read.data.id })).data).toEqual(result.data);
        await db.query('reset role'); const hash = (await db.query('select submission_hash from app_private.attempts where id=$1', [read.data.id])).rows[0].submission_hash; expect(hash).toBe(await digest('answers', input.answers));
    }));
    it('enforces owner, account, quiz, and expiry gates without exposing unavailable content', () => transaction(async () => {
        const quiz = await seed(); const read = await start(quiz); const input = submission(read);
        await claims(db, users[1].id);
        for (const operation of ['read','results']) await rejected({ operation, id: read.data.id }, 'NOT_FOUND');
        await rejected({ operation: 'history', id: quiz.id }, 'NOT_FOUND'); await rejected(input, 'NOT_FOUND');
        await claims(db, users[2].id); await rejected({ operation: 'read', id: read.data.id }, 'ACCOUNT_UNAVAILABLE');
        await db.query('reset role');
        const expired = randomUUID(); await db.query("insert into app_private.attempts(id,owner_id,quiz_id,quiz_version_id,mode,start_key,start_hash,title_snapshot,started_at,expires_at) values($1,$2,$3,$4,'practice',$5,repeat('a',64),'Expired',now()-interval '25 hours',now()-interval '1 hour')", [expired, users[0].id, quiz.id, quiz.versionId, randomUUID()]);
        await claims();
        for (const operation of ['read','results']) await rejected({ operation, id: expired }, 'ATTEMPT_EXPIRED');
        await rejected({ ...input, id: expired }, 'ATTEMPT_EXPIRED'); await rejected({ operation: 'check', id: expired, questionId: read.data.questions[0].id, selectedOptionIndex: 0 }, 'ATTEMPT_EXPIRED');
        await db.query('reset role'); await db.query("update app_private.quizzes set status='deleting' where id=$1", [quiz.id]); await claims();
        for (const operation of ['read','results']) await rejected({ operation, id: read.data.id }, 'NOT_FOUND');
        await rejected(input, 'NOT_FOUND');
        await rejected({ operation: 'history', id: quiz.id }, 'NOT_FOUND');
    }));
    it('paginates only completed history across modes without question JSON', () => transaction(async () => {
        const quiz = await seed(); await start(quiz); const first = await start(quiz); await rpc(submission(first)); const second = await start(quiz, 'exam'); await rpc(submission(second));
        const page = await rpc({ operation: 'history', id: quiz.id, limit: 1 }); expect(page.data).toHaveLength(1); expect(page.data[0].versionNumber).toBe(1); expect(page.pageInfo.nextCursor).toBeTruthy(); expect(JSON.stringify(page)).not.toMatch(/questions|correctAnswerIndex|explanation/);
        const older = await rpc({ operation: 'history', id: quiz.id, limit: 1, cursor: page.pageInfo.nextCursor }); expect(older.data).toHaveLength(1); expect(older.pageInfo.nextCursor).toBeNull(); expect(older.data[0].id).not.toBe(page.data[0].id);
    }));
    it('rolls back checked locks, full completion, and events before commit', async () => {
        await db.query('begin'); await claims(); const quiz = await seed(); const read = await start(quiz); await db.query('commit');
        await db.query('begin'); await claims(); await rpc({ operation: 'check', id: read.data.id, questionId: read.data.questions[0].id, selectedOptionIndex: 0 }); await db.query('rollback');
        await db.query('begin'); await claims(); expect((await rpc({ operation: 'read', id: read.data.id })).checked).toEqual([]); await rpc(submission(read)); await db.query('rollback');
        expect((await db.query('select status from app_private.attempts where id=$1', [read.data.id])).rows[0].status).toBe('in_progress'); expect((await db.query('select count(*)::int n from app_private.attempt_answers where attempt_id=$1', [read.data.id])).rows[0].n).toBe(0); expect((await db.query("select count(*)::int n from app_private.activity_events where operation_id=$1 and event_name='attempt_completed'", [read.data.id])).rows[0].n).toBe(0);
    });
    it('serializes matching starts and same/different checks on separate committed connections', async () => {
        await db.query('begin'); await claims(); const quiz = await seed(); await db.query('commit');
        const input = { operation: 'start', id: quiz.id, mode: 'practice', expectedVersionId: quiz.versionId, key: randomUUID() };
        const starts = await concurrent([input,input]); expect(starts.every(o => o.status === 'fulfilled')).toBe(true); const read = (starts[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof rpc>>>).value; expect((starts[1] as PromiseFulfilledResult<unknown>).value).toEqual(read);
        const check = { operation: 'check', id: read.data.id, questionId: read.data.questions[0].id, selectedOptionIndex: 0 };
        const checks = await concurrent([check,check]); expect((checks[0] as PromiseFulfilledResult<unknown>).value).toEqual((checks[1] as PromiseFulfilledResult<unknown>).value);
        const different = await concurrent([{ ...check, questionId: read.data.questions[1].id }, { ...check, questionId: read.data.questions[1].id, selectedOptionIndex: 1 }]); expect(different.filter(o => o.status === 'fulfilled' && o.value.error === 'ANSWER_LOCKED')).toHaveLength(1);
    });
    it('serializes identical/different submissions and check versus submission into one result/event', async () => {
        await db.query('begin'); await claims(); const quiz = await seed(); const same = await start(quiz, 'exam'); const different = await start(quiz, 'exam'); const race = await start(quiz); await db.query('commit');
        const input = submission(same); const repeated = await concurrent([input,input]); expect((repeated[0] as PromiseFulfilledResult<unknown>).value).toEqual((repeated[1] as PromiseFulfilledResult<unknown>).value);
        const differing = await concurrent([submission(different), submission(different,[1,1,1,null,null])]); expect(differing.filter(o => o.status === 'fulfilled')).toHaveLength(1); expect((differing.find(o => o.status === 'rejected') as PromiseRejectedResult).reason.message).toBe('ATTEMPT_ALREADY_COMPLETED');
        const raced = await concurrent([{ operation: 'check', id: race.data.id, questionId: race.data.questions[0].id, selectedOptionIndex: 1 }, submission(race)]);
        const row = (await db.query('select status from app_private.attempts where id=$1', [race.data.id])).rows[0];
        if (row.status === 'completed') expect((raced[0] as PromiseRejectedResult).reason.message).toBe('ATTEMPT_ALREADY_COMPLETED');
        else expect((raced[1] as PromiseFulfilledResult<{ error: string }>).value.error).toBe('ANSWER_LOCKED');
        expect((await db.query("select count(*)::int n from app_private.activity_events where event_name='attempt_completed' and operation_id=any($1::uuid[])", [[same.data.id,different.data.id]])).rows[0].n).toBe(2);
    });
    it('retrieves an identical committed submit after response loss and after its unfinished lifetime', async () => {
        await db.query('begin'); await claims(); const quiz = await seed(); const read = await start(quiz, 'exam'); const input = submission(read); const result = await rpc(input); await db.query('commit'); // response may be discarded
        // Age only this synthetic fixture using transaction-local administrative trigger bypass.
        await db.query('begin'); await db.query('set local session_replication_role=replica'); await db.query("update app_private.attempts set started_at=started_at-interval '26 hours',expires_at=expires_at-interval '26 hours' where id=$1", [read.data.id]); await db.query('commit');
        await db.query('begin'); await claims(); const retried = await rpc(input); expect(retried.data.completedAt).toBe(result.data.completedAt); expect(retried.data.correctCount).toBe(2); expect((await rpc({ operation: 'results', id: read.data.id })).data.title).toBe('Historical title'); await db.query('commit');
        expect((await db.query("select count(*)::int n from app_private.activity_events where event_name='attempt_completed' and operation_id=$1", [read.data.id])).rows[0].n).toBe(1);
    });
});
