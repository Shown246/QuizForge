import 'server-only';
import { callerClient } from '../../../lib/auth/server';
import { currentAccount } from '../../identity/server/account';
import { HttpError } from '../../../lib/http/security';
import { rpcError } from '../../../lib/db/errors';
import type { Json } from '../../../lib/db/database.types';
import type { ImportDocument } from '../../../lib/validation/questions';
export type Quiz = { id: string; title: string; topic: string | null; difficulty: string | null; collectionId: string; revision: number; versionId: string; versionNumber: number; questionCount: number; document?: ImportDocument; recentAttempts?: { id: string; mode: string; completedAt: string; correctCount: number; totalCount: number }[] };
export type QuizPage = { data: (Quiz & { lastAttempt: { mode: string; completedAt: string; correctCount: number; totalCount: number } | null })[]; pageInfo: { nextCursor: { createdAt: string; id: string } | null } };
export async function quizOperation(input: Record<string, Json | undefined>, expectedOwner?: string | null) {
    const account = await currentAccount();
    if (expectedOwner && expectedOwner !== account.id) throw new HttpError('ACCOUNT_CHANGED', 409, 'The signed-in account changed.');
    const result = await (await callerClient()).rpc('quizforge_quizzes', { input });
    if (result.error) throw rpcError(result.error);
    if ((result.data as { error?: string })?.error) throw new HttpError('RATE_LIMITED', 429, 'Please retry shortly.');
    return result.data;
}
