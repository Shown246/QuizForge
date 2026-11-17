import 'server-only';
import { callerClient } from '../../../lib/auth/server';
import { currentAccount } from '../../identity/server/account';
import { HttpError } from '../../../lib/http/security';
import { rpcError } from '../../../lib/db/errors';
import type { Json } from '../../../lib/db/database.types';
export type Collection = { id: string; name: string; description: string | null; revision: number; createdAt: string; quizCount: number };
export type CollectionPage = { data: Collection[]; pageInfo: { nextCursor: { createdAt: string; id: string } | null } };
export async function collectionQuizzes(id: string, cursor?: { createdAt: string; id: string }) {
    await currentAccount();
    const result = await (await callerClient()).rpc('quizforge_collection_quizzes', { input: { id, ...(cursor ? { cursor } : {}) } });
    if (result.error) throw rpcError(result.error);
    if ((result.data as { error?: string })?.error) throw new HttpError('RATE_LIMITED', 429, 'Please retry shortly.');
    return result.data as unknown as { data: { id: string; title: string; questionCount: number }[]; pageInfo: CollectionPage['pageInfo'] };
}
export async function collectionOperation(input: Record<string, Json | undefined>, expectedOwner?: string | null) {
    const account = await currentAccount();
    if (expectedOwner && expectedOwner !== account.id) throw new HttpError('ACCOUNT_CHANGED', 409, 'The signed-in account changed. This action belongs to the original account.');
    const result = await (await callerClient()).rpc('quizforge_collections', { input });
    if (result.error) throw rpcError(result.error);
    const value = result.data as { error?: string };
    if (value?.error) throw new HttpError(value.error, value.error === 'RATE_LIMITED' ? 429 : 409, value.error === 'COLLECTION_NOT_EMPTY' ? 'Move or delete the quizzes before deleting this collection.' : value.error === 'DELETION_PENDING' ? 'Wait for quiz deletion to finish before deleting this collection.' : 'Please retry shortly.');
    return result.data;
}
