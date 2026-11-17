import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { canonical, digest } from '../src/lib/validation/canonical.ts';
import { readFile, readdir } from 'node:fs/promises';
import { connect, safeFailure } from './database.mjs';
import { createFixtures, removeFixtures, admin } from './fixtures.mjs';
import { createClient } from '@supabase/supabase-js';
const db = await connect().catch(error => { safeFailure(error); return null; });
if (!db)
    process.exit(1);
let users = [];
let count = 0;
async function test(name, body) { await body(); count++; console.log(`PASS ${name}`); }
async function asRole(role, id, body) { await db.query('begin'); try {
    await db.query(`set local role ${role}`);
    await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: id, role: 'authenticated' })]);
    return await body();
}
finally {
    await db.query('rollback');
} }
async function denied(sql, code = '42501', params = []) { await db.query('savepoint rejected'); try {
    await assert.rejects(db.query(sql, params), e => e.code === code);
}
finally {
    await db.query('rollback to savepoint rejected');
} }
try {
    users = await createFixtures();
    const [a, b, u] = users.map(x => x.id);
    await test('trusted Auth timestamps, verification and original registration', async () => { const result = await db.query('select user_id,registered_at,verified_at from app_private.profiles where user_id=any($1::uuid[])', [users.map(x => x.id)]); assert.equal(result.rowCount, 3); for (const user of users) {
        const profile = result.rows.find(x => x.user_id === user.id);
        assert.equal(profile.registered_at.toISOString(), new Date(user.created_at).toISOString());
        assert.equal(!!profile.verified_at, !!user.email_confirmed_at);
    } });
    await test('anonymous, unverified and missing identity are denied', async () => { await asRole('anon', null, () => denied('select public.quizforge_account()')); await asRole('authenticated', null, () => denied('select public.quizforge_account()', 'PT401')); await asRole('authenticated', u, () => denied('select public.quizforge_account()', 'PT403')); });
    await test('trusted missing-profile repair preserves original Auth registration', async () => { await db.query('begin'); try {
        await db.query('delete from app_private.profiles where user_id=$1', [a]);
        await db.query('set local role authenticated');
        await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: a })]);
        assert.equal((await db.query('select public.quizforge_account() as account')).rows[0].account.id, a);
        await db.query('reset role');
        assert.equal((await db.query('select registered_at from app_private.profiles where user_id=$1', [a])).rows[0].registered_at.toISOString(), new Date(users[0].created_at).toISOString());
    }
    finally {
        await db.query('rollback');
    } });
    await test('verified caller reaches RPC; direct private tables and self-verification denied', () => asRole('authenticated', a, async () => { assert.equal((await db.query('select public.quizforge_account() as result')).rows[0].result.id, a); for (const table of ['profiles', 'collections', 'quizzes', 'quiz_versions', 'attempts', 'attempt_answers', 'email_outbox', 'maintenance_jobs', 'deletion_ledger', 'operational_status'])
        await denied(`select * from app_private.${table}`); await denied('update app_private.profiles set verified_at=now() where user_id=$1', '42501', [u]); }));
    await test('actual Auth JWT reaches the allowlisted RPC', async () => { const { data, error } = await admin().auth.admin.generateLink({ type: 'magiclink', email: users[0].email }); assert.equal(error, null); const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }); const verified = await client.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' }); assert.equal(verified.error, null); const result = await client.rpc('quizforge_account'); assert.equal(result.error, null); assert.equal(result.data.id, a); await client.auth.signOut(); });
    await test('actual TypeScript and SQL canonical hashes match shared fixtures', async () => { const fixtures = JSON.parse(await readFile('tests/fixtures/hash-v1.json', 'utf8')); for (const value of fixtures) {
        const text = canonical(value);
        const hash = await digest('content', value);
        const result = await db.query("select app_private.canonical($1::jsonb) as text,app_private.digest('content',$1::jsonb) as hash", [JSON.stringify(value)]);
        assert.equal(result.rows[0].text, text);
        assert.equal(result.rows[0].hash, hash);
    } });
    await test('SQL canonical content validates counts, indexes, NFC and unknown fields', async () => { const question = { text: 'à¦¬à¦¾à¦‚à¦²à¦¾', options: ['a', 'b'], correctAnswerIndex: 0 }; for (const [q, valid] of [[question, true], [{ ...question, correctAnswerIndex: 2 }, false], [{ ...question, correctAnswerIndex: 0.5 }, false], [{ ...question, options: ['Ã©', ' e\u0301 '] }, false], [{ ...question, score: 1 }, false], [{ ...question, text: '\u00a0' }, false]])
        assert.equal((await db.query('select app_private.valid_questions($1::jsonb,false) as valid', [JSON.stringify([q])])).rows[0].valid, valid); for (const n of [0, 1, 100, 101])
        assert.equal((await db.query('select app_private.valid_questions($1::jsonb,false) as valid', [JSON.stringify(Array.from({ length: n }, () => question))])).rows[0].valid, n === 1 || n === 100); });
    await test('ownership FKs, deferred first version, immutability, pinned answers and counts', async () => {
        await db.query('begin');
        try {
            const collection = randomUUID(), foreign = randomUUID(), quiz = randomUUID(), version = randomUUID(), question = randomUUID(), attempt = randomUUID();
            await db.query("insert into app_private.collections(id,owner_id,name,create_key,create_hash) values($1,$2,'Fixture',$3,repeat('a',64)),($4,$5,'Other',$6,repeat('b',64))", [collection, a, randomUUID(), foreign, b, randomUUID()]);
            await denied("insert into app_private.quizzes(owner_id,collection_id,title,create_key,create_hash) values($1,$2,'Foreign',$3,repeat('a',64))", '23503', [a, foreign, randomUUID()]);
            await db.query("insert into app_private.quizzes(id,owner_id,collection_id,title,current_version_id,create_key,create_hash) values($1,$2,$3,'Fixture',$4,$5,repeat('a',64))", [quiz, a, collection, version, randomUUID()]);
            const questions = [{ id: question, text: 'Question', options: ['A', 'B'], correctAnswerIndex: 0 }];
            await db.query("insert into app_private.quiz_versions(id,quiz_id,owner_id,version_number,schema_version,questions,question_count,content_hash) values($1,$2,$3,1,1,$4,1,app_private.digest('content',app_private.content_payload($4::jsonb)))", [version, quiz, a, JSON.stringify(questions)]);
            await db.query('set constraints all immediate');
            await denied("insert into app_private.attempts(owner_id,quiz_id,quiz_version_id,mode,start_key,start_hash,title_snapshot) values($1,$2,$3,'exam',$4,repeat('b',64),'Foreign')", '23503', [b, quiz, version, randomUUID()]);
            await denied('update app_private.quiz_versions set version_number=2 where id=$1', 'P0001', [version]);
            await db.query("insert into app_private.attempts(id,owner_id,quiz_id,quiz_version_id,mode,start_key,start_hash,title_snapshot) values($1,$2,$3,$4,'practice',$5,repeat('a',64),'Fixture')", [attempt, a, quiz, version, randomUUID()]);
            await denied('insert into app_private.attempt_answers(attempt_id,owner_id,question_id,selected_option_index) values($1,$2,$3,2)', 'P0001', [attempt, a, question]);
            await denied('insert into app_private.attempt_answers(attempt_id,owner_id,question_id,selected_option_index) values($1,$2,$3,0)', 'P0001', [attempt, a, randomUUID()]);
            await db.query('insert into app_private.attempt_answers(attempt_id,owner_id,question_id,selected_option_index,checked_at,is_correct) values($1,$2,$3,0,now(),true)', [attempt, a, question]);
            await denied('update app_private.attempt_answers set selected_option_index=1,is_correct=false where attempt_id=$1', 'P0001', [attempt]);
            await denied("update app_private.attempts set status='completed',completed_at=now(),submission_hash=repeat('a',64),correct_count=0,incorrect_count=1,unanswered_count=0,total_count=1 where id=$1", 'P0001', [attempt]);
            await db.query("update app_private.attempts set status='completed',completed_at=now(),submission_hash=repeat('a',64),correct_count=1,incorrect_count=0,unanswered_count=0,total_count=1 where id=$1", [attempt]);
            await denied('update app_private.attempts set title_snapshot=$1 where id=$2', 'P0001', ['Changed', attempt]);
            await db.query('set local role quizforge_learner');
            await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: a })]);
            assert.equal((await db.query('select id from app_private.collections')).rowCount, 1);
            assert.equal((await db.query('select id from app_private.quizzes')).rowCount, 1);
            await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: b })]);
            assert.equal((await db.query('select id from app_private.quiz_versions')).rowCount, 0);
            assert.equal((await db.query('select id from app_private.attempts')).rowCount, 0);
            await denied('select * from app_private.email_outbox');
        }
        finally {
            await db.query('rollback');
        }
    });
    await test('deleting account is immediately denied', async () => { await db.query('begin'); try {
        await db.query("update app_private.profiles set status='deleting' where user_id=$1", [a]);
        await db.query('set local role authenticated');
        await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: a })]);
        await denied('select public.quizforge_account()', 'PT403');
    }
    finally {
        await db.query('rollback');
    } });
    await test('operational payloads, leases and event attributes are constrained', async () => { await db.query('begin'); try {
        await denied("insert into app_private.activity_events(owner_id,event_name,operation_id,attributes) values($1,'quiz_saved',$2,'{\"text\":\"private\"}')", '23514', [a, randomUUID()]);
        await denied("insert into app_private.activity_events(owner_id,event_name,operation_id,attributes) values($1,'attempt_started',$2,'{\"mode\":null}')", '23514', [a, randomUUID()]);
        await denied("insert into app_private.maintenance_jobs(kind,subject_id,state) values('retention',$1,'leased')", '23514', [randomUUID()]);
        await denied("insert into app_private.maintenance_jobs(kind,subject_id,lease_token) values('retention',$1,$2)", '23514', [randomUUID(), randomUUID()]);
        await db.query("insert into app_private.email_outbox(event_id,payload_digest,action,subject_id,ciphertext,key_id,nonce,auth_tag,expires_at) values($1,repeat('a',64),'signup',$2,decode('abcd','hex'),'test',decode(repeat('00',12),'hex'),decode(repeat('00',16),'hex'),now()+interval '1 hour')", [randomUUID(), randomUUID()]);
    }
    finally {
        await db.query('rollback');
    } });
    await test('account shared locks exclude concurrent deletion', async () => { const other = await connect(); try {
        await db.query('begin');
        await db.query('set local role authenticated');
        await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: a })]);
        await db.query('select public.quizforge_account()');
        await other.query('begin');
        await other.query("set local lock_timeout='200ms'");
        await assert.rejects(other.query('select app_private.lock_account_deletion($1)', [a]), e => e.code === '55P03');
    }
    finally {
        await db.query('rollback');
        await other.query('rollback');
        await other.end();
    } });
    await test('separate concurrent connections share atomic throttles', async () => { const connections = await Promise.all(Array.from({ length: 3 }, () => connect())); try {
        const starts = await Promise.all(connections.map(async (c) => { await c.query('begin'); return (await c.query("select date_trunc('minute',now()) as window")).rows[0].window.toISOString(); }));
        assert.equal(new Set(starts).size, 1, 'Concurrent transactions must begin in the same throttle window.');
        const results = await Promise.all(connections.map(async (c) => { await c.query('set local role quizforge_learner'); await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: a })]); const outcomes = []; for (let i = 0; i < 4; i++)
            outcomes.push((await c.query("select app_private.throttle('start') as accepted")).rows[0].accepted); await c.query('commit'); return outcomes; }));
        assert.equal(results.flat().filter(Boolean).length, 10);
    }
    finally {
        await Promise.all(connections.map(async (c) => { await c.query('rollback'); await c.end(); }));
        await db.query('delete from app_private.rate_limit_buckets where subject=$1', [a]);
    } });
    await test('concurrent matching retries share one record; changed payload conflicts', async () => { const connections = await Promise.all([connect(), connect()]); const resource = randomUUID(), key = randomUUID(); try {
        const results = await Promise.all(connections.map(async (c, index) => { await c.query('begin'); await c.query('set local role quizforge_learner'); await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: a })]); const saved = (await c.query("select app_private.replay('edit',$1,$2,repeat('a',64)) as value", [resource, key])).rows[0].value; if (!saved)
            await c.query("insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome) values($1,'edit',$2,$3,repeat('a',64),$4)", [a, resource, key, JSON.stringify({ winner: index })]); const result = saved ?? { winner: index }; await c.query('commit'); return result; }));
        assert.deepEqual(results[0], results[1]);
        assert.equal((await db.query('select count(*)::integer as count from app_private.request_deduplication where owner_id=$1 and resource_id=$2', [a, resource])).rows[0].count, 1);
    }
    finally {
        await Promise.all(connections.map(async (c) => { await c.query('rollback'); await c.end(); }));
        await db.query('delete from app_private.request_deduplication where owner_id=$1', [a]);
    } });
    await test('retry helper rejects changed hashes and replays original outcome', async () => { await asRole('quizforge_learner', a, async () => { const resource = randomUUID(), key = randomUUID(); assert.equal((await db.query("select app_private.replay('edit',$1,$2,repeat('a',64)) as value", [resource, key])).rows[0].value, null); await db.query("insert into app_private.request_deduplication(owner_id,operation,resource_id,key,payload_hash,outcome) values($1,'edit',$2,$3,repeat('a',64),'{\"revision\":2}')", [a, resource, key]); assert.deepEqual((await db.query("select app_private.replay('edit',$1,$2,repeat('a',64)) as value", [resource, key])).rows[0].value, { revision: 2 }); await denied("select app_private.replay('edit',$1,$2,repeat('b',64))", 'PT409', [resource, key]); }); });
    await test('all private tables force RLS; roles have no login/bypass or table ownership', async () => { const tables = await db.query("select relname,relrowsecurity,relforcerowsecurity,pg_get_userbyid(relowner) as owner from pg_class join pg_namespace on pg_namespace.oid=relnamespace where nspname='app_private' and relkind='r'"); assert.ok(tables.rowCount >= 13); for (const t of tables.rows) {
        assert.ok(t.relrowsecurity && t.relforcerowsecurity, t.relname);
        assert.notEqual(t.owner, 'quizforge_learner');
    } const roles = await db.query("select rolcanlogin,rolbypassrls from pg_roles where rolname in ('quizforge_learner','quizforge_operator')"); assert.equal(roles.rowCount, 2); for (const r of roles.rows)
        assert.ok(!r.rolcanlogin && !r.rolbypassrls); assert.equal((await db.query("select has_schema_privilege('quizforge_learner','app_private','CREATE') as allowed")).rows[0].allowed, false); const functions = await db.query("select p.oid::regprocedure::text as name,proconfig,has_function_privilege('anon',p.oid,'EXECUTE') as anon,has_function_privilege('authenticated',p.oid,'EXECUTE') as caller from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='app_private' or(n.nspname='public' and proname like 'quizforge_%')"); for (const f of functions.rows) {
        assert.ok(f.proconfig?.some(v => v.startsWith('search_path=')), f.name);
        assert.equal(f.anon, false, f.name);
        assert.equal(f.caller, ['quizforge_account()', 'quizforge_collections(jsonb)', 'quizforge_collection_quizzes(jsonb)', 'quizforge_mark_recovery()', 'quizforge_quizzes(jsonb)', 'quizforge_attempts(jsonb)', 'quizforge_progress(jsonb)', 'quizforge_deletions(jsonb)'].includes(f.name), f.name);
    } await import('node:fs/promises').then(fs => fs.writeFile('docs/database-function-inventory.json', JSON.stringify(functions.rows, null, 2) + '\n')); });
    await test('fresh application schema can be rebuilt transactionally from ordered migrations', async () => { await db.query('begin'); try {
        await db.query('grant create on schema public to quizforge_learner');
        for (const file of (await readdir('supabase/migrations')).filter(x => x.endsWith('.sql')).sort()) {
            let sql = await readFile('supabase/migrations/' + file, 'utf8');
            sql = sql.replace(/^create role .*;$/gm, '').replace(/^grant quizforge_learner, quizforge_operator to postgres;$/m, '').replaceAll('app_private', 'quizforge_fresh_fixture').replaceAll('public.quizforge_', 'public.quizforge_fresh_').replaceAll('quizforge_auth_sync', 'quizforge_fresh_auth_sync');
            await db.query(sql);
        }
        assert.equal((await db.query("select count(*)::integer as count from pg_tables where schemaname='quizforge_fresh_fixture'")).rows[0].count, 17);
    }
    finally {
        await db.query('rollback');
    } });
    console.log(`${count} database checks passed.`);
}
catch (error) {
    console.error('Database assertion failed:', error.code ?? error.name, error instanceof assert.AssertionError ? error.message : 'Details withheld; inspect the named test and migration.');
    process.exitCode = 1;
}
finally {
    try {
        await removeFixtures(db, users);
    }
    catch (error) {
        safeFailure(error);
    }
    await db.end();
}
