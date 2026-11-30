import Link from 'next/link';
import { requirePageAccount } from '../../features/identity/server/account';
import { SessionBoundary } from '../../features/identity/client/SessionBoundary';
import { collectionOperation, type CollectionPage } from '../../features/collections/server/service';
import { decodeCursor } from '../../features/collections/domain/validation';
export const dynamic = 'force-dynamic';
export default async function Collections({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
    const account = await requirePageAccount(); const { cursor: raw } = await searchParams; const cursor = decodeCursor(raw ?? null);
    const page = await collectionOperation({ operation: 'list', limit: 20, ...(cursor ? { cursor } : {}) }) as unknown as CollectionPage;
    return <><SessionBoundary owner={account.id} /><h1>Collections</h1><Link className="button button-primary" href="/collections/new">Create collection</Link>{page.data.length ? <ul className="catalog" role="list">{page.data.map(item => <li key={item.id}><Link href={`/collections/${item.id}`}>{item.name}</Link><p>{item.description}</p><p>{item.quizCount} quizzes</p></li>)}</ul> : <p className="empty-state">No collections yet. Create one to organize your quizzes.</p>}{page.pageInfo.nextCursor && <Link href={`/collections?cursor=${Buffer.from(JSON.stringify(page.pageInfo.nextCursor)).toString('base64url')}`}>Next page</Link>}</>;
}
