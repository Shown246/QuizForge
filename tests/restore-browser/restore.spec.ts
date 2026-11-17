import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
test('restored application signs in and retains private historical results and deletion gates',async({page,browser})=>{
    test.skip(process.env.LIVE_RESTORE_BROWSER!=='1','Requires the controlled clean-target restore and its isolated build.');
    const state=JSON.parse(await readFile('.local/restore-fixture.json','utf8'));
    const owner=state.users.find((u:{label:string})=>u.label==='historical');
    const other=state.users.find((u:{label:string})=>u.label==='other-owner');
    await page.goto('/sign-in');
    await page.getByLabel('Email',{exact:true}).fill(owner.email);
    await page.getByLabel('Password',{exact:true}).fill(owner.restorePassword);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto(`/attempts/${owner.first.id}/results`);
    await expect(page.getByRole('heading',{name:'Score: 66.7%'})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Original historical title — Results',exact:true})).toBeVisible();
    const review=await page.request.get(`/api/v1/attempts/${owner.first.id}/results`);
    expect(review.status()).toBe(200);expect(review.headers()['cache-control']).toBe('private, no-store');
    expect((await review.json()).data).toEqual(owner.first.review);
    const summary=await page.request.get('/api/v1/progress/summary');expect((await summary.json()).data).toEqual(owner.afterDeleteSummary);
    expect((await page.request.get(`/api/v1/attempts/${owner.deletedAttempt.id}/results`)).status()).toBe(404);
    const second=await browser.newContext();
    try{
        const b=await second.newPage();await b.goto('http://127.0.0.1:3001/sign-in');
        await b.getByLabel('Email',{exact:true}).fill(other.email);await b.getByLabel('Password',{exact:true}).fill(other.password);await b.getByRole('button',{name:'Sign in',exact:true}).click();await expect(b).toHaveURL(/\/dashboard$/);
        expect((await b.request.get(`http://127.0.0.1:3001/api/v1/attempts/${owner.first.id}/results`)).status()).toBe(404);
        await b.goto(`http://127.0.0.1:3001/attempts/${other.first.id}/results`);await expect(b.getByRole('heading',{name:'Score: 66.7%'})).toBeVisible();
    }finally{await second.close();}
});
