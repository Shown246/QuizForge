import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { publicConfig } from './lib/config/public';
export async function proxy(request: NextRequest) {
    const operatorStatus = ['/api/internal/jobs/monitor','/api/internal/backup-status'].includes(request.nextUrl.pathname);
    if (process.env.MAINTENANCE_MODE === '1' && !operatorStatus) return NextResponse.json({error:{code:'MAINTENANCE',message:'QuizForge is temporarily unavailable. Please try again later.'}},{status:503,headers:{'Cache-Control':'private, no-store','Retry-After':'60'}});
    let response = NextResponse.next({ request });
    if (!/^\/(dashboard|collections|quizzes|attempts|deletions|progress|settings|reset-password|sign-in|sign-up|verify-email|recover|auth)(\/|$)/.test(request.nextUrl.pathname) && !request.nextUrl.pathname.startsWith('/api/v1/')) return response;
    const { url, key } = publicConfig(); const client = createServerClient(url, key, { cookies: { getAll: () => request.cookies.getAll(), setAll: values => { for (const { name, value } of values)
            request.cookies.set(name, value); response = NextResponse.next({ request }); for (const { name, value, options } of values)
            response.cookies.set(name, value, options); } } }); await client.auth.getClaims(); response.headers.set('Cache-Control', 'private, no-store'); return response; }
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
