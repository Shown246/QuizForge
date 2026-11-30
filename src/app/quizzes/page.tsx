import Link from 'next/link';
import { requirePageAccount } from '../../features/identity/server/account';
import { SessionBoundary } from '../../features/identity/client/SessionBoundary';
import { quizOperation, type QuizPage } from '../../features/quizzes/server/service';
import { decodeCursor, uuid } from '../../features/collections/domain/validation';
import { notFound } from 'next/navigation';
import { PendingDeletions } from '../../features/operations/client/PendingDeletions';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<{ cursor?: string; collectionId?: string }> }) {
    const account = await requirePageAccount(); const query = await searchParams;
    if (query.collectionId && !uuid.test(query.collectionId)) notFound();
    const cursor = decodeCursor(query.cursor ?? null);
    const page = await quizOperation({ operation: 'list', ...(query.collectionId ? { collectionId: query.collectionId } : {}), ...(cursor ? { cursor } : {}) }) as unknown as QuizPage;
    const next = page.pageInfo.nextCursor;
    return <><SessionBoundary owner={account.id}/><h1>My Quizzes</h1><Link className="button button-primary" href="/quizzes/new">Create quiz</Link><PendingDeletions owner={account.id}/>{page.data.length === 0 ? <p className="empty-state">No quizzes yet. Import your first quiz to begin.</p> : <ul className="catalog" role="list">{page.data.map(q => <li key={q.id}><Link href={`/quizzes/${q.id}`}>{q.title}</Link> — {q.questionCount} questions, version {q.versionNumber}<p>{q.lastAttempt ? `Last ${q.lastAttempt.mode}: ${q.lastAttempt.correctCount}/${q.lastAttempt.totalCount}` : 'No completed attempts'}</p></li>)}</ul>}{next && <Link href={`/quizzes?${new URLSearchParams({ cursor: Buffer.from(JSON.stringify(next)).toString('base64url'), ...(query.collectionId ? { collectionId: query.collectionId } : {}) })}`}>More quizzes</Link>}</>;
}
