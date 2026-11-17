import Link from 'next/link';
import { LocalTime } from '../../../components/LocalTime';
import { StartControls } from '../../../features/attempts/client/StartControls';
import { notFound } from 'next/navigation';
import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { quizOperation, type Quiz } from '../../../features/quizzes/server/service';
import { collectionOperation, type CollectionPage } from '../../../features/collections/server/service';
import { Metadata } from '../../../features/quizzes/client/Metadata';
import { uuid } from '../../../features/collections/domain/validation';
import { HttpError } from '../../../lib/http/security';
import { DeleteControls } from '../../../features/operations/client/DeleteControls';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const account = await requirePageAccount(); const { id } = await params; if (!uuid.test(id)) notFound();
    let quiz: Quiz;
    try { quiz = (await quizOperation({ operation: 'detail', id }) as unknown as { data: Quiz }).data; } catch (error) { if (error instanceof HttpError && error.status === 404) notFound(); throw error; }
    const collections = []; let cursor;
    do { const page = await collectionOperation({ operation: 'list', limit: 50, ...(cursor ? { cursor } : {}) }) as unknown as CollectionPage; collections.push(...page.data); cursor = page.pageInfo.nextCursor; } while (cursor);
    return <><SessionBoundary owner={account.id}/><h1>{quiz.title}</h1><p>{quiz.questionCount} questions Â· Version {quiz.versionNumber} Â· Revision {quiz.revision}</p><Link href={`/collections/${quiz.collectionId}`}>View collection</Link>{' '}<Link href={`/quizzes/${id}/edit`}>Edit questions</Link><h2>Study</h2><StartControls owner={account.id} quizId={id} versionId={quiz.versionId}/><h2>Recent attempts</h2><Link href={`/quizzes/${id}/attempts`}>All quiz attempts</Link>{quiz.recentAttempts?.length ? <ul>{quiz.recentAttempts.map(a => <li key={a.id}><Link href={`/attempts/${a.id}/results`}>{a.mode}: {a.correctCount}/{a.totalCount}</Link> â€” <LocalTime value={a.completedAt}/></li>)}</ul> : <p>No completed attempts yet.</p>}<Metadata quiz={quiz} owner={account.id} collections={collections}/><h2>Delete quiz and history</h2><DeleteControls owner={account.id} quiz={quiz}/></>;
}
