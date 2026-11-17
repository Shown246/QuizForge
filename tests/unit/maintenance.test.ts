import {afterEach,expect,it,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {proxy} from '../../src/proxy';
afterEach(()=>vi.unstubAllEnvs());
it('closes learner, Auth and mutation-worker routes before any session/configuration IO during maintenance',async()=>{
    vi.stubEnv('MAINTENANCE_MODE','1');
    for(const path of ['/','/sign-up','/api/auth/signup','/api/v1/quizzes','/api/internal/jobs/email','/api/internal/jobs/maintenance','/auth/confirm']){
        const response=await proxy(new NextRequest('https://app.test'+path));expect(response.status).toBe(503);expect(response.headers.get('cache-control')).toContain('no-store');expect(response.headers.get('retry-after')).toBe('60');expect((await response.json()).error.code).toBe('MAINTENANCE');
    }
});
it('keeps independently authenticated operator status reachable during an incident',async()=>{
    vi.stubEnv('MAINTENANCE_MODE','1');
    for(const path of ['/api/internal/jobs/monitor','/api/internal/backup-status'])expect((await proxy(new NextRequest('https://app.test'+path))).status).toBe(200);
});
