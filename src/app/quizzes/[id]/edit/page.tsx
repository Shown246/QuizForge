import { notFound } from 'next/navigation';
import { requirePageAccount } from '../../../../features/identity/server/account';
import { SessionBoundary } from '../../../../features/identity/client/SessionBoundary';
import { quizOperation, type Quiz } from '../../../../features/quizzes/server/service';
import { Authoring } from '../../../../features/import/client/Authoring';
import { uuid } from '../../../../features/collections/domain/validation';
import { HttpError } from '../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const account = await requirePageAccount(); const { id } = await params; if (!uuid.test(id)) notFound();
    let quiz: Quiz;
    try { quiz = (await quizOperation({ operation: 'editor', id }) as unknown as { data: Quiz }).data; } catch (error) { if (error instanceof HttpError && error.status === 404) notFound(); throw error; }
    return <><SessionBoundary owner={account.id}/><h1>Edit {quiz.title}</h1><Authoring owner={account.id} quiz={quiz} collections={[]}/></>;
}
