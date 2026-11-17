// Opt-in, real hosted Auth -> signed HTTP hook -> SQL -> local SMTP -> browser.
// Logs only stage names. All identities and captured mail are disposable.
import { chromium } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readdir, readFile, unlink } from 'node:fs/promises';
import { connect } from './database.mjs';
import { admin } from './fixtures.mjs';

const origin = process.env.APP_ORIGIN;
if (origin !== 'http://localhost:3000' || process.env.EMAIL_TRANSPORT !== 'capture') throw new Error('Hosted verification requires localhost and SMTP capture.');
const email = `m1-hook-${randomUUID()}@example.invalid`;
const password = randomUUID() + 'Aa1!';
const db = await connect();
const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
const captures = new Set(); const jobIds = [];
let owner; let stage = 'signup';
function check(value, code) { if (!value) throw new Error(code); }
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
async function waitFor(body, timeout = 95000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) { const value = await body(); if (value) return value; await pause(1000); }
    throw new Error('STAGE_TIMEOUT');
}
async function worker() {
    const response = await context.request.post(`${origin}/api/internal/jobs/email`, { headers: { Authorization: `Bearer ${process.env.EMAIL_WORKER_SECRET}` } });
    check(response.ok(), 'WORKER_UNAVAILABLE');
}
async function capturedToken(action) {
    const job = await waitFor(async () => {
        const result = await db.query('select id,state from app_private.email_outbox where subject_id=$1 and action=$2 and not(id=any($3::uuid[])) order by created_at desc limit 1', [owner, action, jobIds]);
        return result.rows[0];
    });
    jobIds.push(job.id); await worker();
    return waitFor(async () => {
        const row = (await db.query('select state,ciphertext from app_private.email_outbox where id=$1', [job.id])).rows[0];
        check(!['failed','expired','cancelled'].includes(row.state), 'EMAIL_TERMINATED');
        if (row.state !== 'sent') return undefined;
        check(row.ciphertext === null, 'PAYLOAD_NOT_ERASED');
        for (const name of await readdir('.local/mail')) {
            if (!name.endsWith('.eml')) continue;
            const path = `.local/mail/${name}`;
            const raw = await readFile(path, 'utf8');
            if (!raw.includes(`<${job.id}@quizforge.invalid>`)) continue;
            captures.add(path);
            const text = raw.replace(/=\r?\n/g, '').replace(/=3D/gi, '=');
            const token = text.match(/token_hash=((?:pkce_)?[a-f0-9]{32,256})&(?:amp;)?type=(signup|recovery)/i);
            check(token, 'CAPTURE_TOKEN_MISSING');
            return { token_hash: token[1], type: token[2] };
        }
    });
}
async function post(action, data, request = context.request) {
    return request.post(`${origin}/api/auth/${action}`, { headers: { Origin: origin }, data });
}
try {
    const started = Date.now();
    await page.goto(`${origin}/sign-up`);
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    const response = page.waitForResponse(response => response.url().endsWith('/api/auth/sign-up'));
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    check((await response).ok(), 'SIGNUP_REJECTED');
    await page.waitForURL('**/verify-email');
    owner = await waitFor(async () => (await db.query('select id from auth.users where email=$1', [email])).rows[0]?.id);
    await capturedToken('signup');
    console.log('PASS real signup -> hosted signed hook -> encrypted queue -> SMTP capture');

    stage = 'resend'; console.log('Waiting for the provider resend cooldown.');
    while (Date.now() < started + 65000) await pause(1000);
    await page.getByLabel('Email', { exact: true }).fill(email);
    const resend = page.waitForResponse(response => response.url().endsWith('/api/auth/resend'));
    await page.getByRole('button', { name: 'Resend verification email', exact: true }).click();
    check((await resend).ok(), 'RESEND_REJECTED');
    const confirmation = await capturedToken('signup');
    await page.goto(`${origin}/auth/confirm#${new URLSearchParams(confirmation)}`);
    await page.getByRole('button', { name: 'Continue', exact: true }).waitFor();
    check(!(await admin().auth.admin.getUserById(owner)).data.user.email_confirmed_at, 'GET_CONSUMED_TOKEN');
    await page.getByRole('button', { name: 'Continue', exact: true }).click(); await page.waitForURL('**/dashboard');
    check((await context.request.get(`${origin}/api/v1/me`)).ok(), 'VERIFIED_WORKSPACE_DENIED');
    console.log('PASS real resend -> capture -> explicit Continue -> verified workspace');

    stage = 'recovery';
    const recovery = await post('recovery', { email }); check(recovery.ok(), 'RECOVERY_REJECTED');
    const anonymous = await browser.newContext();
    try {
        const absent = await post('recovery', { email: `m1-absent-${randomUUID()}@example.invalid` }, anonymous.request);
        check(absent.status() === recovery.status(), 'RECOVERY_STATUS_ENUMERATION');
        check((await absent.json()).data.message === (await recovery.json()).data.message, 'RECOVERY_MESSAGE_ENUMERATION');
    } finally { await anonymous.close(); }
    const reset = await capturedToken('recovery');
    await page.goto(`${origin}/auth/confirm#${new URLSearchParams(reset)}`); await page.getByRole('button', { name: 'Continue', exact: true }).click(); await page.waitForURL('**/reset-password');
    check((await context.request.get(`${origin}/api/v1/me`)).status() === 403, 'RECOVERY_WORKSPACE_ACCESS');
    const marker = (await context.cookies()).find(cookie => cookie.name === 'qf-recovery'); check(marker, 'MISSING_RECOVERY_MARKER');
    await context.clearCookies({ name: 'qf-recovery' });
    check((await context.request.get(`${origin}/api/v1/me`)).status() === 403, 'RECOVERY_DATABASE_GATE_BYPASSED');
    await context.addCookies([marker]);
    const newPassword = randomUUID() + 'Aa1!';
    await page.getByLabel('New password', { exact: true }).fill(newPassword); await page.getByRole('button', { name: 'Set new password', exact: true }).click(); await page.waitForURL('**/sign-in');
    await page.getByLabel('Email', { exact: true }).fill(email); await page.getByLabel('Password', { exact: true }).fill(newPassword); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForURL('**/dashboard');
    console.log('PASS real recovery -> capture -> reset -> fresh password sign-in; non-enumeration and session gate');
    console.log('Hosted Auth email verification passed (3 real provider events).');
} catch (error) {
    // Never print browser errors/URLs/request data, which may contain tokens.
    console.error(`Hosted email verification failed at ${stage} (${['SIGNUP_REJECTED','RESEND_REJECTED','RECOVERY_REJECTED','STAGE_TIMEOUT','WORKER_UNAVAILABLE','EMAIL_TERMINATED','CAPTURE_TOKEN_MISSING','PAYLOAD_NOT_ERASED','GET_CONSUMED_TOKEN','VERIFIED_WORKSPACE_DENIED','RECOVERY_STATUS_ENUMERATION','RECOVERY_MESSAGE_ENUMERATION','RECOVERY_WORKSPACE_ACCESS','MISSING_RECOVERY_MARKER','RECOVERY_DATABASE_GATE_BYPASSED'].includes(error.message) ? error.message : 'details withheld'}).`);
    process.exitCode = 1;
} finally {
    // Discover the exact disposable identity even if signup's response was lost.
    owner ??= (await db.query('select id from auth.users where email=$1', [email])).rows[0]?.id;
    if (owner) {
        const ids = (await db.query('select id from app_private.email_outbox where subject_id=$1', [owner])).rows.map(row => row.id);
        for (const name of await readdir('.local/mail')) { if (!name.endsWith('.eml')) continue; const path = `.local/mail/${name}`; const raw = await readFile(path,'utf8'); if (ids.some(id => raw.includes(`<${id}@quizforge.invalid>`))) captures.add(path); }
        await db.query('delete from app_private.email_send_reservations where job_id=any($1::uuid[])', [ids]);
        await db.query('delete from app_private.email_outbox where subject_id=$1', [owner]);
        await db.query('delete from app_private.recovery_sessions where owner_id=$1', [owner]);
        await db.query('delete from app_private.request_deduplication where owner_id=$1', [owner]);
        await db.query('delete from app_private.rate_limit_buckets where subject=$1', [owner]);
        await db.query('delete from app_private.profiles where user_id=$1', [owner]);
        const removed = await admin().auth.admin.deleteUser(owner); check(!removed.error, 'FIXTURE_CLEANUP_FAILED');
    }
    for (const path of captures) await unlink(path);
    await browser.close(); await db.end();
    console.log('Disposable hosted-email fixture cleanup completed.');
}
