import { test, expect } from '@playwright/test';

test('dark landing and navigation are usable at desktop/mobile widths', async ({ page }) => {
    const external: string[] = [];
    page.on('request', request => {
        if (!request.url().startsWith('http://localhost:3000')) external.push(request.url());
    });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bring your questions');
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();

    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('link', { name: 'Create Quiz', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(external).toEqual([]);

    await page.getByRole('link', { name: 'Continue as guest' }).click();
    await expect(nav.getByRole('link', { name: 'Guest workspace' })).toHaveAttribute('aria-current', 'page');
    const guestNav = page.getByRole('navigation', { name: 'Guest navigation' });
    await expect(guestNav.getByRole('button', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    await guestNav.getByRole('button', { name: 'Collections' }).click();
    await expect(guestNav.getByRole('button', { name: 'Collections' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Guest collections' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('anonymous API access returns a safe private response', async ({ request }) => {
    const response = await request.get('/api/v1/me');
    expect(response.status()).toBe(401);
    expect(response.headers()['cache-control']).toBe('private, no-store');
    expect((await response.json()).error.code).toBe('UNAUTHENTICATED');
});
