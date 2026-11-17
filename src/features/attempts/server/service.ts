import 'server-only';
import { callerClient } from '../../../lib/auth/server';
import { currentAccount } from '../../identity/server/account';
import { HttpError } from '../../../lib/http/security';
import { rpcError } from '../../../lib/db/errors';
import type { Json } from '../../../lib/db/database.types';
export async function attemptOperation(input: Record<string, Json | undefined>, expectedOwner?: string | null) {
    const account = await currentAccount();
    if (expectedOwner && expectedOwner !== account.id) throw new HttpError('ACCOUNT_CHANGED', 409, 'The signed-in account changed.');
    const result = await (await callerClient()).rpc('quizforge_attempts', { input });
    if (result.error) throw rpcError(result.error);
    const body = result.data as { error?: string; details?: Record<string, unknown> };
    if (body?.error) {
        const code = ['ANSWER_LOCKED','UNANSWERED_CONFIRMATION_REQUIRED','RATE_LIMITED'].includes(body.error) ? body.error : 'SERVICE_UNAVAILABLE';
        throw new HttpError(code, code === 'RATE_LIMITED' ? 429 : code === 'SERVICE_UNAVAILABLE' ? 503 : 409, code === 'ANSWER_LOCKED' ? 'A checked answer is locked. Reconcile with the saved choices.' : code === 'UNANSWERED_CONFIRMATION_REQUIRED' ? 'Confirm the unanswered questions before submitting.' : 'Please retry shortly.', body.details);
    }
    return result.data;
}
