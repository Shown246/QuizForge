import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { Authoring } from '../../../features/import/client/Authoring';
import { collectionOperation, type CollectionPage } from '../../../features/collections/server/service';
export const dynamic='force-dynamic';
export default async function CreateQuiz({ searchParams }: { searchParams: Promise<{ collection?: string }> }) {
 const account=await requirePageAccount(); const collections = []; let cursor;
 do { const page = await collectionOperation({ operation: 'list', limit: 50, ...(cursor ? { cursor } : {}) }) as unknown as CollectionPage; collections.push(...page.data); cursor = page.pageInfo.nextCursor; } while (cursor);
 return <><SessionBoundary owner={account.id}/><h1>Create Quiz</h1><Authoring owner={account.id} collections={collections} initialCollection={(await searchParams).collection}/></>;
}
