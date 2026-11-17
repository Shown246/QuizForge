import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { callerClient } from '../../../lib/auth/server';
import { HttpError } from '../../../lib/http/security';
import { rpcError } from '../../../lib/db/errors';

export async function currentAccount() {
    const client = await callerClient();
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) throw new HttpError('UNAUTHENTICATED', 401, 'Sign in to continue.');
    if ((await cookies()).has('qf-recovery')) throw new HttpError('RECOVERY_REQUIRED', 403, 'Finish resetting your password, then sign in.');
    if (!data.user.email_confirmed_at) throw new HttpError('VERIFICATION_REQUIRED', 403, 'Verify your email before continuing.');
    const result = await client.rpc('quizforge_account');
    if (result.error) throw rpcError(result.error);
    const value = result.data as { id?: unknown; status?: unknown; registeredAt?: unknown; verifiedAt?: unknown };
    if (value?.id !== data.user.id || value.status !== 'active' || typeof value.registeredAt !== 'string' || typeof value.verifiedAt !== 'string') {
        throw new HttpError('SERVICE_UNAVAILABLE', 503, 'The service is temporarily unavailable.');
    }
    return { id: data.user.id, email: data.user.email ?? '', status: 'active' as const, registeredAt: value.registeredAt, verifiedAt: value.verifiedAt };
}

export async function requirePageAccount() {
    try { return await currentAccount(); }
    catch (error) {
        if (error instanceof HttpError && error.status === 401) redirect('/sign-in');
        if (error instanceof HttpError && error.code === 'RECOVERY_REQUIRED') redirect('/reset-password');
        if (error instanceof HttpError && error.status === 403) redirect('/account-unavailable');
        throw error;
    }
}
