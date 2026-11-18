import { test, expect } from '@playwright/test';
import { GUEST_KEY, GUEST_LIFETIME } from '../../src/features/guest/domain/workspace';

const importDocument = { schemaVersion: 1, title: 'Guest biology', questions: [
    { text: 'Which is a cell?', options: ['Neuron', 'Rock'], correctAnswerIndex: 0, explanation: 'A neuron is a nerve cell.' },
    { text: 'Which carries oxygen?', options: ['Red blood cells', 'Platelets'], correctAnswerIndex: 0, explanation: 'Red cells carry oxygen.' },
] };
test('guest import opens Practice directly and study results stay local', async ({ page, context }) => {
    const studyRequests: string[] = []; page.on('request', request => { if (request.url().includes('/api/v1/')) studyRequests.push(request.url()); });
    await page.goto('/'); await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Guest navigation' });
    await nav.getByRole('button', { name: 'Collections', exact: true }).click();
    await page.getByLabel('Collection name').fill('Biology'); await page.getByRole('button', { name: 'Save collection' }).click();
    await expect(page.getByRole('heading', { name: 'Biology', exact: true })).toBeVisible();
    await nav.getByRole('button', { name: 'Create Quiz', exact: true }).click();
    const source = page.getByLabel('JSON source', { exact: true });
    const start = page.getByRole('button', { name: 'Save and start Practice', exact: true });
    await source.fill('{"schemaVersion":1,"questions":[');
    await expect(page.getByText('Fix the JSON source to continue.', { exact: false })).toBeVisible();
    await expect(start).toBeDisabled();
    await source.fill(JSON.stringify(importDocument).replace(/}$/, ',/* safe repair */}'));
    await expect(page.getByText('JSON repaired', { exact: false })).toBeVisible();
    await expect(page.getByLabel('Question text', { exact: true })).toHaveCount(0);
    await expect(page.getByText('A neuron is a nerve cell.', { exact: true })).toHaveCount(0);
    await start.click();
    await expect(page.getByRole('heading', { name: 'Guest biology', exact: true })).toBeVisible();
    await expect(page.getByText('A neuron is a nerve cell.', { exact: true })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Option A', exact: true }).check(); await page.getByRole('button', { name: 'Check Answer', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Checked feedback' })).toContainText('Correct');
    await expect(page.getByRole('radio', { name: 'Option B', exact: true })).toBeDisabled();
    await page.reload(); await expect(page.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume Guest biology (practice)', exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Option A', exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Option B', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Submit attempt', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm unanswered and submit', exact: true }).click();
    await expect(page.getByText('Score: 1/2 (50%)', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back to library', exact: true }).click();
    await page.getByRole('button', { name: 'Edit Guest biology', exact: true }).click();
    await page.getByLabel('Question text', { exact: true }).first().fill('Edited question');
    await page.getByRole('button', { name: 'Save quiz', exact: true }).click();
    await page.getByRole('button', { name: 'Start Exam', exact: true }).click();
    await expect(page.getByText('Edited question', { exact: true })).toBeVisible();
    const optionA = page.getByRole('radio', { name: 'Option A', exact: true });
    await page.getByRole('radio', { name: 'Option B', exact: true }).check();
    await optionA.check();
    await expect(page.getByRole('button', { name: 'Check Answer', exact: true })).toHaveCount(0);
    await expect(page.getByText('A neuron is a nerve cell.', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    // Both questions have an Option A. Wait for navigation before checking it.
    await expect(page.getByRole('heading', { name: 'Question 2 of 2', exact: true })).toBeVisible();
    await optionA.check();
    await expect(page.getByText('2 selected · 0 unanswered', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Submit attempt', exact: true }).click();
    await expect(page.getByText('Score: 2/2 (100%)', { exact: true })).toBeVisible();
    await nav.getByRole('button', { name: 'Progress', exact: true }).click(); await expect(page.getByText('2 completed attempts · Average score: 75%', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Review Guest biology (practice)', exact: true }).click();
    await expect(page.getByText('Which is a cell?', { exact: true })).toBeVisible(); await expect(page.getByText('Edited question', { exact: true })).toHaveCount(0);
    const second = await context.newPage(); await second.goto('/guest'); await expect(second.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    await nav.getByRole('button', { name: 'Settings', exact: true }).click(); await page.getByLabel('Default study mode').selectOption('exam');
    await page.reload(); await nav.getByRole('button', { name: 'Settings', exact: true }).click(); await expect(page.getByLabel('Default study mode')).toHaveValue('exam');
    await page.getByRole('button', { name: 'Clear guest data', exact: true }).click(); await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
    await expect(second.getByRole('alert').filter({ hasText: 'Guest data was cleared' })).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), GUEST_KEY)).toBeNull(); expect(studyRequests).toEqual([]);
});

test('failed sign-in keeps guest data while successful registration deletes it', async ({ page, context }) => {
    await page.goto('/guest'); await expect(page.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    const original = await page.evaluate(key => localStorage.getItem(key), GUEST_KEY);
    await page.route('**/api/auth/sign-in', route => route.fulfill({ status: 400, json: { error: { message: 'Unable to continue.' } } }));
    await page.goto('/sign-in'); await page.getByLabel('Email', { exact: true }).fill('guest@example.com'); await page.getByLabel('Password', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page.getByRole('status')).toContainText('Unable to continue.');
    expect(await page.evaluate(key => localStorage.getItem(key), GUEST_KEY)).toBe(original);
    const second = await context.newPage(); await second.goto('/guest'); await expect(second.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    await page.route('**/api/auth/sign-up', route => route.fulfill({ json: { data: { redirect: '/verify-email' } } }));
    await page.goto('/sign-up'); await page.getByLabel('Email', { exact: true }).fill('guest@example.com'); await page.getByLabel('Password', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Create account', exact: true }).click(); await expect(page).toHaveURL('/verify-email');
    expect(await page.evaluate(key => localStorage.getItem(key), GUEST_KEY)).toBeNull(); await expect(second.getByRole('alert').filter({ hasText: 'Guest data was cleared' })).toBeVisible();
});

test('fixed expiry prunes content on reopening, and successful auth clears guest work', async ({ page, context }) => {
    await page.goto('/sign-in'); await page.getByRole('link', { name: 'Continue as guest', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Guest navigation' }).getByRole('button', { name: 'Collections', exact: true }).click();
    await page.getByLabel('Collection name').fill('Expiring'); await page.getByRole('button', { name: 'Save collection' }).click();
    await expect(page.getByRole('heading', { name: 'Expiring', exact: true })).toBeVisible();
    await page.evaluate(({ key, lifetime }) => { const w = JSON.parse(localStorage.getItem(key)!); w.collections[0].createdAt = Date.now() - lifetime; localStorage.setItem(key, JSON.stringify(w)); }, { key: GUEST_KEY, lifetime: GUEST_LIFETIME });
    await page.reload(); await page.getByRole('navigation', { name: 'Guest navigation' }).getByRole('button', { name: 'Collections', exact: true }).click();
    await expect(page.getByText('No collections yet.', { exact: true })).toBeVisible();
    const second = await context.newPage(); await second.goto('/guest'); await expect(second.getByRole('heading', { name: 'Guest dashboard' })).toBeVisible();
    // Exercise the client success boundary without registering synthetic accounts
    // or making this local-mode acceptance depend on hosted Auth/email services.
    await page.route('**/api/auth/sign-in', route => route.fulfill({ json: { data: { redirect: '/', owner: 'synthetic' } } }));
    await page.goto('/sign-in'); await page.getByLabel('Email', { exact: true }).fill('guest@example.com'); await page.getByLabel('Password', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await expect(page).toHaveURL('/');
    expect(await page.evaluate(key => localStorage.getItem(key), GUEST_KEY)).toBeNull(); await expect(second.getByRole('alert').filter({ hasText: 'Guest data was cleared' })).toBeVisible();
});
