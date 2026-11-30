import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { collectionOperation, collectionQuizzes, type Collection } from '../../../features/collections/server/service';
import { CollectionForm, DeleteCollection } from '../../../features/collections/client/CollectionForm';
import { HttpError } from '../../../lib/http/security';
import { uuid, decodeCursor } from '../../../features/collections/domain/validation';
import { progressOperation } from '../../../features/progress/server/service';
import { percentage, type Coverage } from '../../../features/progress/contracts/progress';
export const dynamic = 'force-dynamic';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cursor?: string }> }) {
    const account = await requirePageAccount(); const { id } = await params; if (!uuid.test(id)) notFound();
    let result;
    try { result = await collectionOperation({ operation: 'detail', id }) as unknown as { data: Collection }; }
    catch (error) { if (error instanceof HttpError && error.status === 404) notFound(); throw error; }
    const collection = result.data;
    const coverage = (await progressOperation({operation:'coverage',collectionId:id}) as unknown as {data:Coverage[]}).data[0];
    const quizzes = await collectionQuizzes(id, decodeCursor((await searchParams).cursor ?? null));
    return <><SessionBoundary owner={account.id}/><h1>{collection.name}</h1><p>{collection.description}</p><p>{coverage.quizCount} quizzes</p><section className="panel" aria-label="Collection coverage"><h2>Quiz coverage</h2><p>{coverage.attemptedCount} attempted / {coverage.quizCount} current quizzes · {percentage(coverage.coverage)}</p><p>{coverage.coverage===null?'Add a quiz to begin.':'A quiz counts once after any completed attempt. Moves carry coverage; edits do not reset it.'}</p></section>{coverage.quizCount === 0 ? <p className="empty-state">This collection is empty. Import your first quiz.</p> : <ul className="catalog" role="list">{quizzes.data.map(quiz => <li key={quiz.id}><Link href={`/quizzes/${quiz.id}`}>{quiz.title}</Link> — {quiz.questionCount} questions</li>)}</ul>}{quizzes.pageInfo.nextCursor && <Link href={`/collections/${id}?cursor=${Buffer.from(JSON.stringify(quizzes.pageInfo.nextCursor)).toString('base64url')}`}>More quizzes</Link>}<Link className="button button-primary" href={`/quizzes/new?collection=${collection.id}`}>Create quiz in this collection</Link><h2>Edit collection</h2><CollectionForm key={collection.revision} collection={collection} owner={account.id}/><DeleteCollection collection={collection} owner={account.id}/></>;
}


