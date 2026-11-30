import Link from 'next/link';
import { LocalTime } from '../../../../components/LocalTime';
import { requirePageAccount } from '../../../../features/identity/server/account';
import { SessionBoundary } from '../../../../features/identity/client/SessionBoundary';
import { attemptOperation } from '../../../../features/attempts/server/service';
import { attemptId } from '../../../../features/attempts/server/http';
import type { Review } from '../../../../features/attempts/contracts/attempt';
import { scorePercent } from '../../../../features/attempts/domain/player';
import { ClearRecovery } from '../../../../features/attempts/client/ClearRecovery';
import { StartControls } from '../../../../features/attempts/client/StartControls';
import { quizOperation, type Quiz } from '../../../../features/quizzes/server/service';
import { Explanation, Markdown } from '../../../../lib/markdown/Markdown';
import { HttpError } from '../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const account = await requirePageAccount(); const { id } = await params;
    let result: Review;
    try { result = (await attemptOperation({ operation: 'results', id: attemptId(id) }) as unknown as { data: Review }).data; }
    catch (error) {
        if (error instanceof HttpError && [403,404,409,410].includes(error.status)) return <><SessionBoundary owner={account.id}/>{[403,404,410].includes(error.status) && <ClearRecovery owner={account.id} id={id}/>}<h1>Results unavailable</h1><p>{error.message}</p><Link href={error.code === 'NOT_COMPLETED' ? `/attempts/${id}` : '/quizzes'}>{error.code === 'NOT_COMPLETED' ? 'Return to player' : 'Back to My Quizzes'}</Link></>;
        throw error;
    }
    const quiz = (await quizOperation({ operation: 'detail', id: result.quizId }) as unknown as { data: Quiz }).data;
    return <><SessionBoundary owner={account.id}/><ClearRecovery owner={account.id} id={id}/><h1>{result.title} — Results</h1><p>{result.mode === 'practice' ? 'Practice' : 'Exam'} · Version {result.versionNumber} · Scoring version {result.scoringVersion}</p><p>Completed <LocalTime value={result.completedAt}/></p><h2 className="score">Score: {scorePercent(result.correctCount, result.totalCount)}</h2><p>{result.correctCount} correct · {result.incorrectCount} incorrect · {result.unansweredCount} unanswered · {result.totalCount} total</p><p><Link href={`/quizzes/${result.quizId}`}>Back to quiz</Link>{' '}<Link href="/quizzes">Back to My Quizzes</Link>{' '}<Link href={`/quizzes/${result.quizId}/attempts`}>All quiz attempts</Link></p><h2>Full review</h2>{result.questions.map(q => <section className="panel" key={q.id} aria-label={`Review question ${q.position}`}><h3>Question {q.position}</h3><Markdown source={q.text}/><p>{q.selectedOptionIndex === null ? 'Unanswered' : q.isCorrect ? 'Correct' : 'Incorrect'}</p><ol type="A">{q.options.map((option, i) => <li key={i}><Markdown source={option}/>{q.selectedOptionIndex === i && <strong>Your choice. </strong>}{q.correctAnswerIndex === i && <strong>Correct answer.</strong>}</li>)}</ol><Explanation source={q.explanation}/></section>)}<h2>Try again</h2><p>A retake uses the quiz’s current version {quiz.versionNumber}. Your completed result stays unchanged.</p><StartControls owner={account.id} quizId={quiz.id} versionId={quiz.versionId}/></>;
}
