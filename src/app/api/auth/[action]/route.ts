import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { callerClient } from '../../../../lib/auth/server';
import { publicConfig } from '../../../../lib/config/public';
import { appOrigin } from '../../../../lib/config/server';
import { HttpError, errorResponse, jsonBody, mutationOrigin, privateJson } from '../../../../lib/http/security';
import { issueProof, verifyProof } from '../../../../features/identity/server/proof';
import { currentAccount } from '../../../../features/identity/server/account';
import { isEmailTokenHash } from '../../../../lib/auth/tokens';

export const dynamic = 'force-dynamic';
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: 300 };
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
    try {
        mutationOrigin(request, appOrigin());
        const { action } = await context.params;
        const input = await jsonBody(request, 16_384) as Record<string, unknown>;
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError('BAD_REQUEST', 400, 'Invalid request.');
        const client = await callerClient();
        const jar = await cookies();
        const email = typeof input.email === 'string' ? input.email.trim() : '';
        const password = typeof input.password === 'string' ? input.password : '';
        const captchaToken = typeof input.captchaToken === 'string' ? input.captchaToken : undefined;
        const callback = `${appOrigin()}/auth/confirm`;
        const emailValid = email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        const genericError = () => new HttpError('AUTH_FAILED', 400, 'Unable to continue. Check your details or request a fresh link and retry.');
        if (['sign-up', 'sign-in', 'resend', 'recovery'].includes(action) && !emailValid) throw new HttpError('INVALID_EMAIL', 422, 'Enter a valid email address.');
        if (['sign-up', 'sign-in', 'reset', 'reauthenticate'].includes(action) && (password.length < 8 || password.length > 1024)) throw new HttpError('INVALID_PASSWORD', 422, 'Use a password between 8 and 1,024 characters.');
        if (action === 'sign-up') {
            const { error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: callback, captchaToken } });
            if (error) throw genericError();
            return privateJson({ data: { message: 'If registration can proceed, a verification email will arrive. Check your inbox or request a fresh link.', redirect: '/verify-email' } });
        }
        if (action === 'sign-in') {
            const { data, error } = await client.auth.signInWithPassword({ email, password, options: { captchaToken } });
            if (error) throw genericError();
            jar.delete('qf-recovery'); jar.delete('qf-reauth');
            return privateJson({ data: { redirect: '/dashboard', owner: data.user.id } });
        }
        if (action === 'resend' || action === 'recovery') {
            const cooldown = jar.get(`qf-${action}-cooldown`);
            if (cooldown) throw new HttpError('RATE_LIMITED', 429, 'Wait 60 seconds before requesting another link.');
            // Provider limits remain authoritative, including per-address/IP and CAPTCHA controls.
            // Deliberately use one response for all provider outcomes. A hook
            // failure for an existing account must not enumerate that account.
            await (action === 'resend'
                ? await client.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callback, captchaToken } })
                : await client.auth.resetPasswordForEmail(email, { redirectTo: callback, captchaToken }));
            jar.set(`qf-${action}-cooldown`, '1', { ...cookieOptions, maxAge: 60 });
            return privateJson({ data: { message: 'If this address is eligible, a fresh email will arrive. You can retry after 60 seconds.' } });
        }
        if (action === 'sign-out') {
            const { error } = await client.auth.signOut();
            if (error) throw genericError();
            jar.delete('qf-recovery'); jar.delete('qf-reauth');
            return privateJson({ data: { redirect: '/sign-in' } });
        }
        if (action === 'confirm') {
            if (input.type !== 'signup' && input.type !== 'recovery') throw genericError();
            if (!isEmailTokenHash(input.token_hash)) throw genericError();
            // Never consume on GET. Destinations are fixed, with no client-controlled redirect.
            const { data, error } = await client.auth.verifyOtp({ token_hash: input.token_hash, type: input.type });
            if (error || !data.user || !data.session) throw new HttpError('LINK_EXPIRED', 400, 'This link is expired or already used. Request a fresh link.');
            jar.delete('qf-reauth');
            if (input.type === 'recovery') {
                const marked = await client.rpc('quizforge_mark_recovery');
                if (marked.error) { await client.auth.signOut(); throw genericError(); }
                const claims = await client.auth.getClaims();
                const session = claims.data?.claims.session_id;
                if (typeof session !== 'string') throw genericError();
                // Keep the workspace gate after the reset proof expires. Only a
                // completed reset, password sign-in or sign-out clears it.
                jar.set('qf-recovery', issueProof(data.user.id, session, 'recovery'), { ...cookieOptions, maxAge: 31_536_000 });
            } else jar.delete('qf-recovery');
            return privateJson({ data: { redirect: input.type === 'recovery' ? '/reset-password' : '/dashboard' } });
        }
        if (action === 'reset') {
            const { data, error } = await client.auth.getUser();
            const claims = await client.auth.getClaims();
            const session = claims.data?.claims.session_id;
            if (error || !data.user || typeof session !== 'string' || !verifyProof(jar.get('qf-recovery')?.value, data.user.id, session, 'recovery')) throw new HttpError('LINK_EXPIRED', 403, 'Request a fresh recovery link before resetting your password.');
            const changed = await client.auth.updateUser({ password });
            if (changed.error) throw genericError();
            await client.auth.signOut();
            jar.delete('qf-recovery'); jar.delete('qf-reauth');
            return privateJson({ data: { redirect: '/sign-in', message: 'Password updated. Sign in with your new password.' } });
        }
        if (action === 'reauthenticate') {
            const account = await currentAccount();
            const claims = await client.auth.getClaims();
            const session = claims.data?.claims.session_id;
            const config = publicConfig();
            // Separate ephemeral client: proving the password must never replace the current session/account.
            const probe = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false } });
            const result = await probe.auth.signInWithPassword({ email: account.email, password });
            const matches = !result.error && result.data.user?.id === account.id;
            if (result.data.session) await probe.auth.signOut({ scope: 'local' });
            if (!matches || typeof session !== 'string') throw genericError();
            jar.set('qf-reauth', issueProof(account.id, session, 'deletion'), cookieOptions);
            return privateJson({ data: { message: 'Identity confirmed for five minutes. You can now confirm account deletion.' } });
        }
        throw new HttpError('NOT_FOUND', 404, 'Resource unavailable.');
    } catch (error) { return errorResponse(error); }
}
