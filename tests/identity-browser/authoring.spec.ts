import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin } from '../../scripts/fixtures.mjs';
import { connect } from '../../scripts/database.mjs';
const importDocument = { schemaVersion: 1, title: 'বাংলা quiz', topic: 'Code', difficulty: 'mixed', questions: [{ text: 'বাংলা **question**\n```js\nconst x = 1;\n```', options: ['One','Two','Three'], correctAnswerIndex: 1 }] };
test('import repairs, save and start recovery, Practice results, and editing a saved quiz', async ({ page }) => {
    test.setTimeout(90000);
    const password = randomUUID() + 'Aa1!'; const created = await admin().auth.admin.createUser({ email: `m2-${randomUUID()}@example.invalid`, password, email_confirm: true });
    if (created.error || !created.data.user) throw new Error('Synthetic account unavailable.'); const owner = created.data.user;
    page.on('dialog', dialog => dialog.accept());
    try {
        await page.goto('/sign-in'); await page.getByLabel('Email', { exact: true }).fill(owner.email!); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page).toHaveURL(/\/dashboard$/);
        const collectionResponse = await page.request.post('/api/v1/collections', { headers: { Origin: new URL(page.url()).origin, 'Idempotency-Key': randomUUID() }, data: { name: 'M2 library' } }); expect(collectionResponse.status()).toBe(201); const collectionId = (await collectionResponse.json()).data.id;
        await page.goto(`/quizzes/new?collection=${collectionId}`);
        await page.getByText('Prepare JSON with an external AI tool', { exact: true }).click();
        await page.getByLabel('Prompt topic', { exact: true }).fill('বাংলা code');
        await page.getByLabel('Question count', { exact: true }).fill('101'); await expect(page.getByRole('button', { name: 'Copy prompt', exact: true })).toBeDisabled();
        await page.getByLabel('Question count', { exact: true }).fill('100');
        await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('unavailable')) } }); });
        await page.getByRole('button', { name: 'Copy prompt', exact: true }).click(); await expect(page.getByText('Select the prompt text and copy it', { exact: false })).toBeVisible();
        await page.getByText('Prepare JSON with an external AI tool', { exact: true }).click();
        const start = page.getByRole('button', { name: 'Save and start Practice', exact: true });
        await page.getByLabel('JSON source', { exact: true }).fill('{"schemaVersion":1,"schemaVersion":1,"questions":[]}'); await expect(page.getByText('Duplicate object key.', { exact: false })).toBeVisible(); await expect(start).toBeDisabled();
        const raw = '```json\n' + JSON.stringify(importDocument).replace(/}$/, ',/* review */}') + '\n```';
        await page.getByLabel('JSON source', { exact: true }).fill(raw, { timeout: 5000 });
        await expect(page.getByText('JSON repaired', { exact: false })).toBeVisible();
        await expect(page.getByLabel('Question text', { exact: true })).toHaveCount(0);
        await page.reload(); await expect(page.getByLabel('JSON source', { exact: true })).toHaveValue(raw);
        const saveKeys: string[] = []; const startKeys: string[] = [];
        await page.route('**/api/v1/quizzes', async route => {
            if (route.request().method() !== 'POST') return route.continue();
            saveKeys.push(route.request().headers()['idempotency-key']);
            if (saveKeys.length === 1) { await route.fetch(); await route.abort('failed'); }
            else await route.continue();
        });
        await page.route('**/api/v1/quizzes/*/attempts', async route => {
            if (route.request().method() !== 'POST') return route.continue();
            startKeys.push(route.request().headers()['idempotency-key']);
            if (startKeys.length === 1) { await route.fetch(); await route.abort('failed'); }
            else await route.continue();
        });
        await start.click();
        await expect(page.getByText('Save outcome is uncertain.', { exact: false })).toBeVisible();
        await page.getByRole('button', { name: 'Retry same save', exact: true }).click();
        await expect(page.getByText('The Practice start outcome is uncertain.', { exact: false })).toBeVisible();
        await page.reload();
        await page.getByRole('button', { name: 'Retry starting Practice', exact: true }).click();
        await expect(page).toHaveURL(/\/attempts\/[0-9a-f-]+$/);
        expect(saveKeys).toEqual([saveKeys[0], saveKeys[0]]);
        expect(startKeys).toEqual([startKeys[0], startKeys[0]]);
        await expect(page.getByRole('heading', { name: 'বাংলা quiz', exact: true })).toBeVisible();
        await expect(page.locator('pre code')).toContainText('const x = 1;');
        await expect(page.getByText('Correct answer.', { exact: true })).toHaveCount(0);
        await expect(page.getByText('No explanation provided.', { exact: true })).toHaveCount(0);
        await page.getByRole('radio', { name: 'Option B', exact: true }).check();
        await page.getByRole('button', { name: 'Submit attempt', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Score: 100%', exact: true })).toBeVisible();
        await expect(page.getByText('Correct answer.', { exact: true })).toBeVisible();
        await expect(page.getByText('No explanation provided.', { exact: true })).toBeVisible();
        await page.getByRole('link', { name: 'Back to quiz', exact: true }).click();
        await expect(page).toHaveURL(/\/quizzes\/[0-9a-f-]+$/);
        const id = page.url().split('/').pop()!;
        const detail = await page.request.get(`/api/v1/quizzes/${id}`); expect(detail.headers()['cache-control']).toBe('private, no-store'); expect(JSON.stringify(await detail.json())).not.toContain('correctAnswerIndex');
        await page.getByLabel('Title', { exact: true }).fill('Renamed quiz'); await page.getByRole('button', { name: 'Save metadata', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Renamed quiz', exact: true })).toBeVisible(); await expect(page.getByText('2 questions')).toHaveCount(0);
        await page.getByRole('link', { name: 'Edit questions', exact: true }).click(); await page.getByLabel('Question text', { exact: true }).fill('Local correction');
        const latest = (await (await page.request.get(`/api/v1/quizzes/${id}`)).json()).data;
        const changed = await page.request.patch(`/api/v1/quizzes/${id}`, { headers: { Origin: new URL(page.url()).origin, 'Idempotency-Key': randomUUID() }, data: { title: 'Concurrent rename', expectedRevision: latest.revision } }); expect(changed.status()).toBe(200);
        await page.getByRole('button', { name: 'Save content', exact: true }).click(); await expect(page.getByText('This quiz changed. Your draft is retained.', { exact: false })).toBeVisible(); await expect(page.getByLabel('Question text', { exact: true })).toHaveValue('Local correction');
        await page.getByRole('button', { name: 'Discard draft and reload latest', exact: true }).click();
        await page.getByLabel('Question text', { exact: true }).fill('Local correction'); await page.getByRole('button', { name: 'Save content', exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`/quizzes/${id}$`)); await expect(page.getByText(/Version 2.*Revision/)).toBeVisible();
        await page.goto(`/collections/${collectionId}`); await expect(page.getByRole('link', { name: 'Concurrent rename', exact: true })).toBeVisible();
        await page.goto('/quizzes'); await expect(page.getByRole('link', { name: 'Concurrent rename', exact: true })).toBeVisible();
        const oversized = await page.request.post('/api/v1/quizzes', { headers: { Origin: new URL(page.url()).origin, 'Idempotency-Key': randomUUID() }, data: { padding: 'x'.repeat(3 * 1024 * 1024) } }); expect(oversized.status()).toBe(413);
        await page.goto(`/quizzes/new?collection=${collectionId}`);
        const large={schemaVersion:1,questions:Array.from({length:100},(_,i)=>({...importDocument.questions[0],text:`Worker question ${i+1} `+'X'.repeat(1000)}))};
        const largeRaw=JSON.stringify(large).replace(/}$/,',/* worker repair */}');
        await page.getByLabel('JSON source',{exact:true}).fill(largeRaw);await expect(page.getByText('JSON repaired', { exact: false })).toBeVisible();
        await expect(start).toBeEnabled();
        await page.getByLabel('JSON source',{exact:true}).fill(JSON.stringify({...large,schemaVersion:2}));
        await page.getByLabel('JSON source',{exact:true}).fill(JSON.stringify(importDocument));
        await expect(start).toBeEnabled();await page.waitForTimeout(500);
        await expect(start).toBeEnabled();
        const collapsedRaw=JSON.stringify({...large,questions:large.questions.map(q=>({...q,text:'Q'.repeat(3000)}))},null,2);
        const intercepted=await page.getByLabel('JSON source',{exact:true}).evaluate((element,raw)=>{const field=element as HTMLTextAreaElement;field.setSelectionRange(0,field.value.length);const clipboard=new DataTransfer();clipboard.setData('text/plain',raw.replaceAll('\n','\r\n'));return !field.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:clipboard}));},collapsedRaw);
        expect(intercepted).toBe(true);
        await expect(page.getByText('Original JSON source',{exact:true})).toBeFocused();
        await expect(page.getByLabel('JSON source',{exact:true})).not.toBeVisible();await expect(page.getByLabel('JSON source',{exact:true})).toHaveValue(collapsedRaw);
        await expect(start).toBeEnabled();
        await page.getByText('Original JSON source',{exact:true}).click();await expect(page.getByLabel('JSON source',{exact:true})).toBeVisible();
        await page.getByLabel('JSON source',{exact:true}).fill(JSON.stringify(importDocument));
        await page.evaluate(()=>{Object.defineProperty(window,'Worker',{configurable:true,value:class{constructor(){throw new Error('Controlled unavailable worker.');}}});});
        await page.getByLabel('JSON source',{exact:true}).fill(largeRaw);
        await expect(page.getByText('Background validation is unavailable.',{exact:false})).toBeVisible();
        await expect(page.getByLabel('JSON source',{exact:true})).toHaveValue(largeRaw);
        await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
        await page.goto(`/quizzes/new?collection=${collectionId}`); await page.getByLabel('JSON source', { exact: true }).fill(JSON.stringify(importDocument)); await expect(start).toBeEnabled(); await expect(page.getByText('Refresh recovery is unavailable.', { exact: false })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.getByLabel('JSON source', { exact: true }).fill('x'.repeat(2 * 1024 * 1024 + 1)); await expect(page.getByText('Import exceeds 2 MiB. Existing source retained.')).toBeVisible();
    } finally {
        const db = await connect(); try {
            await db.query('delete from app_private.activity_events where owner_id=$1', [owner.id]); await db.query('delete from app_private.request_deduplication where owner_id=$1', [owner.id]); await db.query('delete from app_private.rate_limit_buckets where subject=$1', [owner.id]);
            await db.query('delete from app_private.attempt_answers where owner_id=$1', [owner.id]); await db.query('delete from app_private.attempts where owner_id=$1', [owner.id]);
            await db.query('begin'); await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=$1", [owner.id]); await db.query('delete from app_private.quiz_versions where owner_id=$1', [owner.id]); await db.query('delete from app_private.quizzes where owner_id=$1', [owner.id]); await db.query('commit'); await db.query('delete from app_private.collections where owner_id=$1', [owner.id]); await db.query('delete from app_private.profiles where user_id=$1', [owner.id]);
        } finally { await db.end(); await admin().auth.admin.deleteUser(owner.id); }
    }
});





