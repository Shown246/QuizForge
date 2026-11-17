import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '../../../../components/LocalTime';
import { requirePageAccount } from '../../../../features/identity/server/account';
import { SessionBoundary } from '../../../../features/identity/client/SessionBoundary';
import { attemptOperation } from '../../../../features/attempts/server/service';
import { attemptId, historyParams } from '../../../../features/attempts/server/http';
import type { HistoryPage } from '../../../../features/attempts/contracts/attempt';
import { scorePercent } from '../../../../features/attempts/domain/player';
import { HttpError } from '../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cursor?: string }> }) {
    const account = await requirePageAccount(); const { id } = await params; const search = await searchParams;
    let history: HistoryPage;
    try { history = await attemptOperation({ operation: 'history', id: attemptId(id), ...historyParams(new URLSearchParams(search.cursor ? { cursor: search.cursor } : {})) }) as unknown as HistoryPage; }
    catch (error) { if (error instanceof HttpError && error.status === 404) notFound(); throw error; }
    return <><SessionBoundary owner={account.id}/><h1>Quiz attempt history</h1><Link href={`/quizzes/${id}`}>Back to quiz</Link>{history.data.length ? <><h2>Scores in chronological order (this page)</h2>{history.data.length===1 && !history.pageInfo.nextCursor && !search.cursor && <p>One completed attempt. Complete another attempt before comparing a trend.</p>}<p>Compare the labeled modes and versions; edited quizzes can contain different questions.</p><ol>{history.data.toReversed().map(a => <li key={a.id}><Link href={`/attempts/${a.id}/results`}>{a.title} Â· {a.mode} Â· v{a.versionNumber} Â· {scorePercent(a.correctCount, a.totalCount)}</Link><p>{a.correctCount} correct Â· {a.incorrectCount} incorrect Â· {a.unansweredCount} unanswered Â· <LocalTime value={a.completedAt}/></p></li>)}</ol></> : <p>No completed attempts yet.</p>}{history.pageInfo.nextCursor && <Link href={`?cursor=${Buffer.from(JSON.stringify(history.pageInfo.nextCursor)).toString('base64url')}`}>Older attempts</Link>}</>;
}
