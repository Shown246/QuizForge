import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin } from '../../scripts/fixtures.mjs';
import { connect } from '../../scripts/database.mjs';
const importDocument = { schemaVersion: 1, questions: Array.from({ length: 5 }, (_, i) => ({ text: `à¦¬à¦¾à¦‚à¦²à¦¾ question ${i + 1}\n\n\`\`\`js\nconst n = ${i};\n\`\`\``, options: ['First','Second','Third'], correctAnswerIndex: i % 2, ...(i === 0 ? { explanation: 'PRIVATE EXPLANATION SENTINEL' } : {}) })) };
async function login(page: Page, email: string, password: string) { await page.goto('/sign-in'); await page.getByLabel('Email', { exact: true }).fill(email); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page).toHaveURL(/\/dashboard$/); }
async function fixture(page: Page) {
    const password = randomUUID() + 'Aa1!'; const created = await admin().auth.admin.createUser({ email: `m3-${randomUUID()}@example.invalid`, password, email_confirm: true });
    if (created.error || !created.data.user) throw new Error('Synthetic account unavailable.'); const owner = created.data.user;
    page.on('dialog', dialog => dialog.accept());
    await login(page, owner.email!, password);
    const headers = { Origin: new URL(page.url()).origin, 'Idempotency-Key': randomUUID() };
    const collection = await page.request.post('/api/v1/collections', { headers, data: { name: 'M3 collection' } }); expect(collection.status()).toBe(201);
    const collectionId = (await collection.json()).data.id;
    const response = await page.request.post('/api/v1/quizzes', { headers: { ...headers, 'Idempotency-Key': randomUUID() }, data: { title: 'Historical quiz', collectionId, document: importDocument } }); expect(response.status()).toBe(201);
    const quiz = (await response.json()).data;
    return { owner, password, headers, quiz, cleanup: async () => {
        const db = await connect(); try {
            await db.query('delete from app_private.activity_events where owner_id=$1', [owner.id]); await db.query('delete from app_private.attempt_answers where owner_id=$1', [owner.id]); await db.query('delete from app_private.attempts where owner_id=$1', [owner.id]); await db.query('delete from app_private.request_deduplication where owner_id=$1', [owner.id]); await db.query('delete from app_private.rate_limit_buckets where subject=$1', [owner.id]);
            await db.query('begin'); await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=$1", [owner.id]); await db.query('delete from app_private.quiz_versions where owner_id=$1', [owner.id]); await db.query('delete from app_private.quizzes where owner_id=$1', [owner.id]); await db.query('commit'); await db.query('delete from app_private.collections where owner_id=$1', [owner.id]); await db.query('delete from app_private.profiles where user_id=$1', [owner.id]);
        } finally { await db.end(); await admin().auth.admin.deleteUser(owner.id); }
    } };
}
test('Practice recovers lost requests and a session, scores unchecked answers, and keeps historical review pinned', async ({ page, context }) => {
    test.setTimeout(120000); const f = await fixture(page); let stale: Page | undefined;
    try {
        let lostStart = true;
        await page.route('**/api/v1/quizzes/*/attempts', async route => { if (route.request().method() === 'POST' && lostStart) { lostStart = false; await route.fetch(); await route.abort('failed'); } else await route.continue(); });
        await page.goto(`/quizzes/${f.quiz.id}`); await page.getByRole('button', { name: 'Start Practice', exact: true }).click(); await expect(page.getByText('Start outcome is uncertain.', { exact: false })).toBeVisible();
        await page.reload(); await page.getByRole('button', { name: 'Retry same start', exact: true }).click(); await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]+$/);
        const attemptId = page.url().split('/').pop()!;
        const safe = await page.request.get(`/api/v1/attempts/${attemptId}`); expect(safe.headers()['cache-control']).toBe('private, no-store'); expect(JSON.stringify(await safe.json())).not.toMatch(/correctAnswerIndex|explanation|isCorrect|SENTINEL/);
        const html = await (await page.request.get(`/attempts/${attemptId}`)).text(); expect(html).not.toMatch(/PRIVATE EXPLANATION SENTINEL|correctAnswerIndex|isCorrect/);
        stale = await context.newPage(); stale.on('dialog', dialog => dialog.accept()); await stale.goto(`/attempts/${attemptId}`); await stale.getByRole('radio', { name: 'Option B', exact: true }).check();
        await expect(page.locator('pre code')).toContainText('const n = 0;');
        await page.getByRole('radio', { name: 'Option A', exact: true }).check();
        let checks = 0; await page.route('**/api/v1/attempts/*/check', async route => { checks++; if (checks === 1) await route.abort('failed'); else if (checks === 2) { await route.fetch(); await route.abort('failed'); } else await route.continue(); });
        await page.getByRole('button', { name: 'Check Answer', exact: true }).click(); await expect(page.getByText('Check outcome is uncertain.', { exact: false })).toBeVisible(); await expect(page.getByRole('region', { name: 'Checked feedback' })).toHaveCount(0);
        await page.getByRole('button', { name: 'Retry same check' }).click(); await expect(page.getByRole('button', { name: 'Retry same check' })).toBeEnabled(); await page.getByRole('button', { name: 'Retry same check' }).click();
        await expect(page.getByRole('region', { name: 'Checked feedback' })).toContainText('PRIVATE EXPLANATION SENTINEL'); await expect(page.getByRole('radio', { name: 'Option A', exact: true })).toBeDisabled();
        await stale.getByRole('button', { name: 'Check Answer', exact: true }).click(); await expect(stale.getByRole('region', { name: 'Checked feedback' })).toBeVisible(); await expect(stale.getByRole('radio', { name: 'Option A', exact: true })).toBeChecked(); await expect(stale.getByRole('radio', { name: 'Option B', exact: true })).toBeDisabled(); await stale.close(); stale = undefined;
        await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.getByRole('radio', { name: 'Option B', exact: true }).check(); await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.getByRole('radio', { name: 'Option B', exact: true }).check();
        await page.reload(); await expect(page.getByRole('heading', { name: 'Question 3 of 5' })).toBeVisible(); await expect(page.getByRole('radio', { name: 'Option B', exact: true })).toBeChecked();
        const storage = await page.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.includes(':attempt:')).map(([, v]) => v).join('')); expect(storage).not.toMatch(/correctAnswerIndex|explanation|isCorrect|SENTINEL|access_token/);
        await page.getByLabel('Jump to question').selectOption('0'); await expect(page.getByRole('region', { name: 'Checked feedback' })).toBeVisible();
        const changed = await page.request.post(`/api/v1/quizzes/${f.quiz.id}/versions`, { headers: { ...f.headers, 'Idempotency-Key': randomUUID() }, data: { expectedRevision: 1, baseVersionId: f.quiz.versionId, document: { ...importDocument, questions: importDocument.questions.map(q => ({ ...q, text: 'Future content', correctAnswerIndex: 2 })) } } }); expect(changed.status()).toBe(200);
        const renamed = await page.request.patch(`/api/v1/quizzes/${f.quiz.id}`, { headers: { ...f.headers, 'Idempotency-Key': randomUUID() }, data: { expectedRevision: 2, title: 'Future title' } }); expect(renamed.status()).toBe(200);
        await page.getByRole('button', { name: 'Submit attempt', exact: true }).click(); await expect(page.getByRole('alertdialog')).toContainText('2 unanswered'); await page.getByRole('button', { name: 'Return to questions' }).click(); await expect(page.getByRole('alertdialog')).toHaveCount(0);
        await context.clearCookies(); await page.getByRole('button', { name: 'Submit attempt', exact: true }).click(); await page.getByRole('button', { name: 'Confirm unanswered and submit' }).click(); await expect(page.getByText('Session expired.', { exact: false }).last()).toBeVisible();
        const authTab = await context.newPage(); await login(authTab, f.owner.email!, f.password); await authTab.close(); await page.bringToFront();
        let lostSubmit = true; let frozen: string | null = null;
        await page.route('**/api/v1/attempts/*/submit', async route => { if (lostSubmit) { lostSubmit = false; frozen = route.request().postData(); await route.fetch(); await route.abort('failed'); } else { expect(route.request().postData()).toBe(frozen); await route.continue(); } });
        await page.getByRole('button', { name: 'Retry same submission' }).click(); await expect(page.getByText('Submission outcome is uncertain.', { exact: false })).toBeVisible(); await expect(page.getByRole('radio', { name: 'Option B', exact: true })).toBeDisabled();
        await page.getByRole('button', { name: 'Retry same submission' }).click(); await expect(page).toHaveURL(new RegExp(`/attempts/${attemptId}/results$`));
        await expect(page.getByRole('heading', { name: 'Historical quiz â€” Results' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Score: 40%' })).toBeVisible(); await expect(page.getByText('2 correct Â· 1 incorrect Â· 2 unanswered Â· 5 total', { exact: true })).toBeVisible(); await expect(page.getByRole('region', { name: 'Review question 1', exact: true })).toContainText('à¦¬à¦¾à¦‚à¦²à¦¾ question 1'); await expect(page.getByText('No explanation provided.', { exact: true })).toHaveCount(4);
        const review = await (await page.request.get(`/api/v1/attempts/${attemptId}/results`)).json();
        const laterRename = await page.request.patch(`/api/v1/quizzes/${f.quiz.id}`, { headers: { ...f.headers, 'Idempotency-Key': randomUUID() }, data: { expectedRevision: 3, title: 'Later title' } }); expect(laterRename.status()).toBe(200);
        await page.reload(); expect(await (await page.request.get(`/api/v1/attempts/${attemptId}/results`)).json()).toEqual(review);
        expect(await page.evaluate(() => Object.keys(sessionStorage).some(k => k.endsWith(`:attempt:${location.pathname.split('/')[2]}`)))).toBe(false);
        await page.getByRole('button', { name: 'Start Exam', exact: true }).click(); await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]+$/); expect(page.url()).not.toContain(attemptId); await expect(page.getByRole('heading', { name: 'Later title', exact: true })).toBeVisible(); await expect(page.getByText('Future content', { exact: true })).toBeVisible(); await expect(page.getByRole('button', { name: 'Check Answer' })).toHaveCount(0);
    } finally { await stale?.close(); await f.cleanup(); }
});
test('Exam allows revisions without feedback, reconciles two tabs and survives a fresh sign-in for history', async ({ page, context, browser }) => {
    test.setTimeout(90000); const f = await fixture(page); let second: Page | undefined;
    try {
        await page.goto(`/quizzes/${f.quiz.id}`);
        const version = await page.request.post(`/api/v1/quizzes/${f.quiz.id}/versions`, { headers: { ...f.headers, 'Idempotency-Key': randomUUID() }, data: { expectedRevision: 1, baseVersionId: f.quiz.versionId, document: { ...importDocument, questions: importDocument.questions.map(q => ({ ...q, correctAnswerIndex: 2 })) } } }); expect(version.status()).toBe(200);
        const staleStart=page.waitForResponse(r=>r.url().endsWith(`/api/v1/quizzes/${f.quiz.id}/attempts`)&&r.request().method()==='POST'); await page.getByRole('button', { name: 'Start Exam', exact: true }).click(); const conflict=(await (await staleStart).json()).error; expect(conflict.code).toBe('QUIZ_UPDATED'); await expect(page.getByText('This quiz has a newer version.', { exact: false })).toBeVisible(); await page.getByRole('button', { name: 'Reload current quiz' }).click(); await page.getByRole('button', { name: 'Start Exam', exact: true }).click(); await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]+$/);
        const attemptId = page.url().split('/').pop()!; const read = await (await page.request.get(`/api/v1/attempts/${attemptId}`)).json(); expect(JSON.stringify(read)).not.toMatch(/correctAnswerIndex|explanation|isCorrect|checked|SENTINEL/);
        expect(await (await page.request.get(page.url())).text()).not.toMatch(/PRIVATE EXPLANATION SENTINEL|correctAnswerIndex|isCorrect|initialChecked/);
        const denied = await page.request.post(`/api/v1/attempts/${attemptId}/check`, { headers: f.headers, data: { questionId: read.data.questions[0].id, selectedOptionIndex: 0 } }); expect(denied.status()).toBe(403);
        await page.getByRole('radio', { name: 'Option A', exact: true }).check(); await page.getByRole('radio', { name: 'Option C', exact: true }).check(); await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.getByRole('button', { name: 'Previous', exact: true }).click(); await expect(page.getByRole('radio', { name: 'Option C', exact: true })).toBeChecked(); await page.reload(); await expect(page.getByRole('radio', { name: 'Option C', exact: true })).toBeChecked();
        await expect(page.getByRole('button', { name: 'Check Answer' })).toHaveCount(0); await expect(page.getByRole('region', { name: 'Checked feedback' })).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        second = await context.newPage(); second.on('dialog', dialog => dialog.accept()); await second.goto(`/attempts/${attemptId}`); await second.getByRole('radio', { name: 'Option B', exact: true }).check();
        await page.getByRole('button', { name: 'Submit attempt', exact: true }).click(); await page.getByRole('button', { name: 'Confirm unanswered and submit' }).click(); await expect(page.getByRole('heading', { name: 'Score: 20%' })).toBeVisible();
        await second.getByRole('button', { name: 'Submit attempt', exact: true }).click(); await second.getByRole('button', { name: 'Confirm unanswered and submit' }).click(); await expect(second).toHaveURL(new RegExp(`/attempts/${attemptId}/results$`)); await expect(second.getByRole('heading', { name: 'Score: 20%' })).toBeVisible(); await second.close(); second = undefined;
        const fresh = await browser.newContext({ timezoneId: 'Asia/Dhaka' }); try { const device = await fresh.newPage(); await login(device, f.owner.email!, f.password); await device.goto(`/quizzes/${f.quiz.id}/attempts`); await expect(device.getByRole('link', { name: /Historical quiz.*exam.*20%/ })).toBeVisible(); await device.getByRole('link', { name: /Historical quiz.*exam.*20%/ }).click(); await expect(device.getByRole('heading', { name: 'Score: 20%' })).toBeVisible(); const saved = await (await device.request.get(`/api/v1/attempts/${attemptId}/results`)).json(); const localDate = await device.evaluate(value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), saved.data.completedAt); await expect(device.locator('main time')).toHaveText(localDate); } finally { await fresh.close(); }
        const db = await connect(); try { expect((await db.query("select count(*)::int n from app_private.activity_events where event_name='attempt_completed' and operation_id=$1", [attemptId])).rows[0].n).toBe(1); } finally { await db.end(); }
    } finally { await second?.close(); await f.cleanup(); }
});
test('player discards malformed or unavailable recovery and clears expired/deleted attempts', async ({ page }) => {
    test.setTimeout(90000); const f = await fixture(page);
    try {
        await page.goto(`/quizzes/${f.quiz.id}`); await page.getByRole('button', { name: 'Start Practice', exact: true }).click(); await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]+$/); const attemptId = page.url().split('/').pop()!; const key = `quizforge:${f.owner.id}:attempt:${attemptId}`;
        await page.getByRole('radio', { name: 'Option A', exact: true }).check(); await page.evaluate(k => sessionStorage.setItem(k, '{'), key); await page.reload(); await expect(page.getByText('Incompatible recovery data was discarded.', { exact: false })).toBeVisible(); await expect(page.getByRole('radio', { name: 'Option A', exact: true })).not.toBeChecked();
        await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; }); await page.reload(); await expect(page.getByText('Refresh recovery is unavailable.', { exact: false })).toBeVisible(); await page.getByRole('radio', { name: 'Option A', exact: true }).check(); await page.getByRole('button', { name: 'Check Answer', exact: true }).click(); await expect(page.getByRole('region', { name: 'Checked feedback' })).toBeVisible();
        const db = await connect(); try {
            await db.query('begin'); await db.query('set local session_replication_role=replica'); await db.query("update app_private.attempts set started_at=started_at-interval '26 hours',expires_at=expires_at-interval '26 hours' where id=$1", [attemptId]); await db.query('commit');
            await page.reload(); await expect(page.getByRole('heading', { name: 'Attempt unavailable' })).toBeVisible(); await expect(page.getByText('This unfinished attempt expired.', { exact: false })).toBeVisible(); expect(await page.evaluate(k => sessionStorage.getItem(k), key)).toBeNull();
            await db.query("update app_private.quizzes set status='deleting' where id=$1", [f.quiz.id]); const hidden = await page.request.get(`/api/v1/attempts/${attemptId}`); expect(hidden.status()).toBe(404);
        } finally { await db.end(); }
    } finally { await f.cleanup(); }
});
