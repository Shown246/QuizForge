import 'server-only';
import { studyClient } from '../../identity/server/study-client';
import { rpcError } from '../../../lib/db/errors';
import { HttpError } from '../../../lib/http/security';
import type { Json } from '../../../lib/db/database.types';
export async function deletionOperation(input: Record<string, Json>, expectedOwner?: string | null) {
    const result = await (await studyClient(expectedOwner)).rpc('quizforge_deletions', { input });
    if (result.error) throw rpcError(result.error);
    if ((result.data as { error?: string })?.error) throw new HttpError('RATE_LIMITED',429,'Please retry shortly.');
    return result.data;
}
