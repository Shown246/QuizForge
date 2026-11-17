import 'server-only';
import { callerClient } from '../../../lib/auth/server';
import { currentAccount } from '../../identity/server/account';
import { rpcError } from '../../../lib/db/errors';
import { HttpError } from '../../../lib/http/security';
import type { Json } from '../../../lib/db/database.types';
export async function progressOperation(input: Record<string, Json | undefined>) {
    await currentAccount();
    const result = await (await callerClient()).rpc('quizforge_progress', { input });
    if (result.error) throw rpcError(result.error);
    if ((result.data as { error?: string })?.error) throw new HttpError('RATE_LIMITED', 429, 'Please retry shortly.');
    return result.data;
}
