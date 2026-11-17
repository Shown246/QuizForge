import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin } from '../../scripts/fixtures.mjs';
import { connect } from '../../scripts/database.mjs';
test('verified login, collection create/edit/delete and sign-out clear reachable tab state', async ({ page, context }) => {
    const password = randomUUID() + 'Aa1!';
    const user = await admin().auth.admin.createUser({ email: `m1-${randomUUID()}@example.invalid`, password, email_confirm: true });
    if (user.error || !user.data.user) throw new Error('Synthetic account unavailable.');
    const owner = user.data.user;
    try {
        await page.goto('/sign-in'); await page.getByLabel('Email', { exact: true }).fill(owner.email!); await page.getByLabel('Password', { exact: true }).fill(password); await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await expect(page).toHaveURL(/\/dashboard$/); await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
        await page.getByRole('link', { name: 'Collections', exact: true }).click(); await page.getByRole('link', { name: 'Create collection', exact: true }).click();
        await page.getByLabel('Name', { exact: true }).fill('à¦¬à¦¾à¦‚à¦²à¦¾ ðŸ§ '); await page.getByLabel('Description', { exact: true }).fill('Private study'); await page.getByRole('button', { name: 'Create collection', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'à¦¬à¦¾à¦‚à¦²à¦¾ ðŸ§ ', exact: true })).toBeVisible();
        await page.getByLabel('Name', { exact: true }).fill('Renamed collection'); await page.getByRole('button', { name: 'Save changes', exact: true }).click(); await expect(page.getByRole('heading', { name: 'Renamed collection', exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Delete collection', exact: true }).click(); await expect(page).toHaveURL(/\/collections$/);
        await page.evaluate(() => sessionStorage.setItem('quizforge:private-test', 'private draft'));
        const other = await context.newPage(); await other.goto('/settings'); await other.evaluate(() => sessionStorage.setItem('quizforge:private-test', 'other draft'));
        await page.goto('/settings');
        await page.getByLabel('Password', { exact: true }).fill('Wrong-password-123!');
        const rejectedProof = page.waitForResponse(response => response.url().endsWith('/api/auth/reauthenticate'));
        await page.getByRole('button', { name: 'Confirm password', exact: true }).click(); expect((await rejectedProof).status()).toBe(400);
        expect((await context.cookies()).some(cookie => cookie.name === 'qf-reauth')).toBe(false);
        await page.getByLabel('Password', { exact: true }).fill(password);
        const acceptedProof = page.waitForResponse(response => response.url().endsWith('/api/auth/reauthenticate'));
        await page.getByRole('button', { name: 'Confirm password', exact: true }).click(); expect((await acceptedProof).ok()).toBe(true);
        expect((await context.cookies()).some(cookie => cookie.name === 'qf-reauth' && cookie.httpOnly)).toBe(true);
        expect((await page.request.get('/api/v1/me')).ok()).toBe(true);
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await expect(page).toHaveURL(/\/sign-in$/); await expect(other).toHaveURL(/\/sign-in$/);
        expect(await other.evaluate(() => sessionStorage.getItem('quizforge:private-test'))).toBeNull(); await other.close();
        await page.goto('/dashboard'); await expect(page).toHaveURL(/\/sign-in$/);
    } finally {
        const db = await connect();
        try { await db.query('delete from app_private.request_deduplication where owner_id=$1', [owner.id]); await db.query('delete from app_private.rate_limit_buckets where subject=$1', [owner.id]); await db.query('delete from app_private.collections where owner_id=$1', [owner.id]); await db.query('delete from app_private.profiles where user_id=$1', [owner.id]); }
        finally { await db.end(); await admin().auth.admin.deleteUser(owner.id); }
    }
});
test('signup token landing GET does not consume; explicit Continue verifies once', async ({ page }) => {
    const email = `m1-${randomUUID()}@example.invalid`;
    const link = await admin().auth.admin.generateLink({ type: 'signup', email, password: randomUUID() + 'Aa1!' });
    if (link.error || !link.data.user || !link.data.properties) throw new Error('Synthetic confirmation link unavailable.');
    const owner = link.data.user;
    try {
        let consumption = 0; page.on('request', request => { if (request.url().endsWith('/api/auth/confirm')) consumption++; });
        const fragment = new URLSearchParams({ token_hash: link.data.properties.hashed_token, type: 'signup' });
        await page.goto(`/auth/confirm#${fragment}`); await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
        expect(consumption).toBe(0); await expect.poll(() => page.url().includes('#')).toBe(false);
        const before = await admin().auth.admin.getUserById(owner.id); expect(!!before.data.user?.email_confirmed_at).toBe(false);
        await page.getByRole('button', { name: 'Continue', exact: true }).click(); await expect(page).toHaveURL(/\/dashboard$/);
        await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible(); await page.waitForLoadState('load');
        await page.goto(`/auth/confirm#${fragment}`); await page.getByRole('button', { name: 'Continue', exact: true }).click(); await expect(page.getByRole('status')).toContainText('expired or already used');
    } finally {
        const db = await connect(); try { await db.query('delete from app_private.recovery_sessions where owner_id=$1', [owner.id]); await db.query('delete from app_private.rate_limit_buckets where subject=$1', [owner.id]); await db.query('delete from app_private.profiles where user_id=$1', [owner.id]); } finally { await db.end(); await admin().auth.admin.deleteUser(owner.id); }
    }
});
test('recovery is gated until password reset, then requires fresh sign-in', async ({ page }) => {
    const created = await admin().auth.admin.createUser({ email: `m1-${randomUUID()}@example.invalid`, password: randomUUID() + 'Aa1!', email_confirm: true });
    if (created.error || !created.data.user) throw new Error('Synthetic account unavailable.');
    const owner = created.data.user;
    const link = await admin().auth.admin.generateLink({ type: 'recovery', email: owner.email! });
    if (link.error || !link.data.properties) throw new Error('Synthetic recovery link unavailable.');
    try {
        await page.goto(`/auth/confirm#${new URLSearchParams({ token_hash: link.data.properties.hashed_token, type: 'recovery' })}`);
        await page.getByRole('button', { name: 'Continue', exact: true }).click(); await expect(page).toHaveURL(/\/reset-password$/);
        const before = await page.request.get('/api/v1/me'); expect(before.status()).toBe(403);
        await page.getByLabel('New password', { exact: true }).fill(randomUUID() + 'Aa1!'); await page.getByRole('button', { name: 'Set new password', exact: true }).click(); await expect(page).toHaveURL(/\/sign-in$/);
        expect((await page.request.get('/api/v1/me')).status()).toBe(401);
    } finally {
        const db = await connect(); try { await db.query('delete from app_private.recovery_sessions where owner_id=$1', [owner.id]); await db.query('delete from app_private.rate_limit_buckets where subject=$1', [owner.id]); await db.query('delete from app_private.profiles where user_id=$1', [owner.id]); } finally { await db.end(); await admin().auth.admin.deleteUser(owner.id); }
    }
});
