import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { admin } from '../../scripts/fixtures.mjs';
import { connect } from '../../scripts/database.mjs';
async function fixture(page: Page) {
    const password=randomUUID()+'Aa1!';const created=await admin().auth.admin.createUser({email:`m4-${randomUUID()}@example.invalid`,password,email_confirm:true});if(created.error||!created.data.user) throw new Error('Synthetic identity unavailable.');const owner=created.data.user;
    await page.goto('/sign-in');await page.getByLabel('Email',{exact:true}).fill(owner.email!);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/dashboard$/);await expect(page.getByRole('heading',{name:'Dashboard',exact:true})).toBeVisible();
    const origin=new URL(page.url()).origin;const headers={Origin:origin,'X-QuizForge-Account':owner.id};
    const collection=await page.request.post('/api/v1/collections',{headers:{...headers,'Idempotency-Key':randomUUID()},data:{name:'Progress collection'}});expect(collection.status()).toBe(201);const collectionId=(await collection.json()).data.id;
    async function quiz(n:number,title:string) {
        const document={schemaVersion:1,questions:Array.from({length:n},()=>({text:'Question',options:['A','B'],correctAnswerIndex:0}))};
        const response=await page.request.post('/api/v1/quizzes',{headers:{...headers,'Idempotency-Key':randomUUID()},data:{title,collectionId,document}});expect(response.status()).toBe(201);return {...(await response.json()).data,document};
    }
    return {owner,password,headers,collectionId,quiz,cleanup:async()=>{
        const db=await connect();try {await db.query('begin');
            await db.query('delete from app_private.attempt_answers where owner_id=$1',[owner.id]);await db.query('delete from app_private.attempts where owner_id=$1',[owner.id]);await db.query("update app_private.quizzes set status='deleting',current_version_id=null where owner_id=$1",[owner.id]);await db.query('delete from app_private.quiz_versions where owner_id=$1',[owner.id]);await db.query('delete from app_private.quizzes where owner_id=$1',[owner.id]);await db.query('delete from app_private.collections where owner_id=$1',[owner.id]);await db.query('delete from app_private.activity_events where owner_id=$1',[owner.id]);await db.query('delete from app_private.request_deduplication where owner_id=$1',[owner.id]);await db.query('delete from app_private.rate_limit_buckets where subject=$1',[owner.id]);await db.query('delete from app_private.recovery_sessions where owner_id=$1',[owner.id]);await db.query('delete from app_private.maintenance_jobs where deletion_id in(select id from app_private.deletion_ledger where owner_id=$1)',[owner.id]);await db.query('delete from app_private.deletion_ledger where owner_id=$1',[owner.id]);await db.query('delete from app_private.profiles where user_id=$1',[owner.id]);await db.query('commit');
        } finally {await db.end();await admin().auth.admin.deleteUser(owner.id);}
    }};
}
async function complete(page:Page,q:{id:string;versionId:string},headers:Record<string,string>) {
    const start=await page.request.post(`/api/v1/quizzes/${q.id}/attempts`,{headers:{...headers,'Idempotency-Key':randomUUID()},data:{mode:'exam',expectedVersionId:q.versionId}});expect(start.status()).toBe(201);const a=(await start.json()).data;
    const done=await page.request.post(`/api/v1/attempts/${a.id}/submit`,{headers,data:{confirmUnanswered:true,answers:a.questions.map((x:{id:string},i:number)=>({questionId:x.id,selectedOptionIndex:i?null:0}))}});expect(done.status()).toBe(200);return a;
}
test('progress uses exact attempt means, current distinct coverage and labeled chronological history',async({page})=>{
    test.setTimeout(90000);const f=await fixture(page);try {
        await expect(page.getByText('Complete a Practice or Exam attempt to see your average score.')).toBeVisible();const one=await f.quiz(1,'One question');const nine=await f.quiz(9,'Nine questions');
        await page.goto(`/collections/${f.collectionId}`);await expect(page.getByRole('region',{name:'Collection coverage'})).toContainText('0 attempted / 2 current quizzes');await complete(page,one,f.headers);const result=await complete(page,nine,f.headers);
        await page.goto('/dashboard');await expect(page.locator('dd').last()).toHaveText('55.6%');await expect(page.getByRole('table')).toContainText('exam / v1');await page.goto('/progress');await expect(page.getByRole('table')).toContainText('11.1%');await expect(page.getByRole('table')).toContainText('100%');
        const summary=await page.request.get('/api/v1/progress/summary');expect(summary.headers()['cache-control']).toBe('private, no-store');expect((await summary.json()).data.averageScore).toBeCloseTo(55.5555);
        await page.goto(`/quizzes/${nine.id}/attempts`);await expect(page.getByText('One completed attempt.',{exact:false})).toBeVisible();await expect(page.getByRole('link',{name:/Nine questions.*exam.*v1.*11.1%/})).toHaveAttribute('href',`/attempts/${result.id}/results`);
        await page.goto(`/collections/${f.collectionId}`);await expect(page.getByRole('region',{name:'Collection coverage'})).toContainText('2 attempted / 2 current quizzes');
        const destination=await page.request.post('/api/v1/collections',{headers:{...f.headers,'Idempotency-Key':randomUUID()},data:{name:'Moved collection'}});const dest=(await destination.json()).data;
        const edit=await page.request.post(`/api/v1/quizzes/${one.id}/versions`,{headers:{...f.headers,'Idempotency-Key':randomUUID()},data:{expectedRevision:1,baseVersionId:one.versionId,document:{...one.document,questions:[{text:'Edited',options:['A','B'],correctAnswerIndex:1}]}}});expect(edit.status()).toBe(200);
        const move=await page.request.patch(`/api/v1/quizzes/${one.id}`,{headers:{...f.headers,'Idempotency-Key':randomUUID()},data:{expectedRevision:2,collectionId:dest.id}});expect(move.status()).toBe(200);
        await page.goto(`/collections/${dest.id}`);await expect(page.getByRole('region',{name:'Collection coverage'})).toContainText('1 attempted / 1 current quizzes');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    } finally {await f.cleanup();}
});
test('quiz deletion recovers a lost reply after navigation and shows pending, failed and complete states accurately',async({page})=>{
    test.setTimeout(90000);const f=await fixture(page);try {
        const q=await f.quiz(1,'Delete this quiz');const a=await complete(page,q,f.headers);await page.goto(`/quizzes/${q.id}`);
        const trigger=page.getByRole('button',{name:'Delete quiz',exact:true});await trigger.click();await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(trigger).toBeFocused();await trigger.click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(trigger).toBeFocused();
        let lost=true;let requestKey:string|undefined;await page.route(`**/api/v1/quizzes/${q.id}`,async route=>{if(route.request().method()==='DELETE'&&lost){lost=false;requestKey=route.request().headers()['idempotency-key'];await route.fetch();await route.abort('failed');}else {if(route.request().method()==='DELETE') expect(route.request().headers()['idempotency-key']).toBe(requestKey);await route.continue();}});
        await trigger.click();await page.getByLabel('I understand this deletion is permanent').check();await page.getByRole('button',{name:'Confirm permanent deletion'}).click();await expect(page.getByRole('dialog')).toContainText('Deletion outcome is uncertain.');await page.keyboard.press('Escape');
        await page.goto('/quizzes');await page.getByRole('button',{name:'Retry same deletion',exact:true}).click();await page.getByLabel('I understand this deletion is permanent').check();await page.getByRole('button',{name:'Confirm permanent deletion'}).click();await expect(page).toHaveURL(/\/deletions\/[0-9a-f-]+$/);await expect(page.getByRole('region',{name:'Deletion status'})).toContainText('Deletion pending.');const jobId=page.url().split('/').pop()!;
        expect((await page.request.get(`/api/v1/attempts/${a.id}/results`)).status()).toBe(404);expect((await page.request.get(`/api/v1/collections/${f.collectionId}/coverage`)).status()).toBe(200);expect((await (await page.request.get('/api/v1/progress/summary')).json()).data.completedAttempts).toBe(0);
        const db=await connect();try {
            const j=(await db.query("select public.quizforge_maintenance($1::jsonb) value",[JSON.stringify({operation:'claim',jobId})])).rows[0].value.data;
            await db.query('select public.quizforge_maintenance($1::jsonb)',[JSON.stringify({operation:'fail',id:jobId,lease:j.lease,error:'JOURNAL_UNAVAILABLE'})]);await page.getByRole('button',{name:'Refresh deletion status'}).click();await expect(page.getByRole('region',{name:'Deletion status'})).toContainText('A step failed');
            // Browser fixture drives known-safe metadata transitions. Independent
            // receipt verification and real worker purges run in integration.
            await db.query('update app_private.maintenance_jobs set next_attempt_at=now() where id=$1',[jobId]);let work=(await db.query('select public.quizforge_maintenance($1::jsonb) value',[JSON.stringify({operation:'claim',jobId})])).rows[0].value.data;
            await db.query('select public.quizforge_maintenance($1::jsonb)',[JSON.stringify({operation:'journal',id:jobId,lease:work.lease,receipt:'local-v1:'+'e'.repeat(64)})]);
            for(let i=0;i<5;i++){work=(await db.query('select public.quizforge_maintenance($1::jsonb) value',[JSON.stringify({operation:'claim',jobId})])).rows[0].value.data;if(!work)break;await db.query('select public.quizforge_maintenance($1::jsonb)',[JSON.stringify({operation:'advance',id:jobId,lease:work.lease})]);}
        }finally{await db.end();}
        await page.getByRole('button',{name:'Refresh deletion status'}).click();await expect(page.getByRole('region',{name:'Deletion status'})).toContainText('Deletion complete.');const removed=await page.request.delete(`/api/v1/collections/${f.collectionId}`,{headers:{...f.headers,'Idempotency-Key':randomUUID()},data:{expectedRevision:1}});expect(removed.status()).toBe(204);
    }finally{await f.cleanup();}
});
test('account deletion requires recent reauthentication, clears reachable drafts and denies stale tabs',async({page,context})=>{
    test.setTimeout(90000);const f=await fixture(page);let stale:Page|undefined;try {
        const denied=await page.request.post('/api/v1/account/deletion',{headers:{...f.headers,'Idempotency-Key':randomUUID()},data:{confirm:true}});expect(denied.status()).toBe(403);
        expect((await page.request.post('/api/internal/jobs/maintenance',{data:{}})).status()).toBe(401);
        const quiz=await f.quiz(1,'Unfinished stale tab');const start=await page.request.post(`/api/v1/quizzes/${quiz.id}/attempts`,{headers:{...f.headers,'Idempotency-Key':randomUUID()},data:{mode:'practice',expectedVersionId:quiz.versionId}});expect(start.status()).toBe(201);const attempt=(await start.json()).data;
        stale=await context.newPage();await stale.goto(`/attempts/${attempt.id}`);await stale.getByRole('radio',{name:'Option A',exact:true}).check();await page.bringToFront();
        await page.goto('/settings');await page.getByRole('button',{name:'Delete account',exact:true}).click();await page.getByRole('button',{name:'Cancel',exact:true}).click();await expect(page.getByRole('button',{name:'Delete account',exact:true})).toBeFocused();
        await page.getByLabel('Password',{exact:true}).fill(f.password);await page.getByRole('button',{name:'Confirm password',exact:true}).click();await expect(page.getByText('Identity confirmed for five minutes.',{exact:false})).toBeVisible();
        await page.evaluate(owner=>sessionStorage.setItem(`quizforge:${owner}:import:synthetic`,'synthetic private draft'),f.owner.id);
        const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/account/deletion')&&r.request().method()==='POST');await page.getByRole('button',{name:'Delete account',exact:true}).click();await page.getByLabel('I understand this deletion is permanent').check();await page.getByRole('button',{name:'Confirm permanent deletion'}).click();expect((await response).status()).toBe(202);await expect(page).toHaveURL(/\/account-deletion-requested$/);await expect(page.getByRole('heading',{name:'Account deletion requested'})).toBeVisible();
        expect(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('quizforge:')))).toBe(false);await expect(stale).toHaveURL(/\/sign-in$/);expect(await stale.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('quizforge:')))).toBe(false);
        const db=await connect();try {expect((await db.query('select status from app_private.profiles where user_id=$1',[f.owner.id])).rows[0].status).toBe('deleting');expect((await db.query('select state from app_private.maintenance_jobs where subject_id=$1',[f.owner.id])).rows[0].state).toBe('pending');}finally{await db.end();}
    }finally{await stale?.close();await f.cleanup();}
});
