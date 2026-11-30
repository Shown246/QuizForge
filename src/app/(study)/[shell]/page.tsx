import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { AuthForm } from '../../../features/identity/client/AuthForm';
import { DeleteControls } from '../../../features/operations/client/DeleteControls';
import { progressOperation } from '../../../features/progress/server/service';
import { percentage, type Summary } from '../../../features/progress/contracts/progress';
import { AttemptsTable } from '../../../features/progress/components/AttemptsTable';
import { historyParams } from '../../../features/attempts/server/http';
import type { HistoryPage } from '../../../features/attempts/contracts/attempt';
const shells: Record<string,string> = { dashboard:'Dashboard', progress:'Progress', settings:'Settings' };
export const dynamic = 'force-dynamic';
export default async function Shell({params,searchParams}:{params:Promise<{shell:string}>;searchParams:Promise<{cursor?:string}>}) {
    const {shell}=await params; if (!shells[shell]) notFound();
    const account=await requirePageAccount();
    if (shell==='settings') return <><SessionBoundary owner={account.id}/><h1>Settings</h1>
        <p>Email: {account.email}</p><p>Registered: {new Date(account.registeredAt).toLocaleDateString('en-GB')}</p><p>Email verified</p>
        <AuthForm action="sign-out"/><p><Link href="/recover">Recover your account</Link></p>
        <section className="panel" aria-labelledby="deletion-heading"><h2 id="deletion-heading">Account deletion</h2><p>Deletion permanently removes your quizzes, collections and results. There is no undo. Confirm your password to establish identity for five minutes, then confirm deletion.</p><AuthForm action="reauthenticate"/><DeleteControls owner={account.id}/></section>
    </>;
    const search=await searchParams;
    const [summaryResult,recentResult]=await Promise.all([
        progressOperation({operation:'summary'}),
        progressOperation({operation:'recent',...historyParams(new URLSearchParams(search.cursor?{cursor:search.cursor}:{})),...(shell==='dashboard'?{limit:5}:{})}),
    ]);
    const summary=(summaryResult as unknown as {data:Summary}).data; const recent=recentResult as unknown as HistoryPage;
    return <><SessionBoundary owner={account.id}/><h1>{shells[shell]}</h1>
        <dl className="metrics">
            <div><dt>Saved quizzes</dt><dd>{summary.quizCount}</dd></div>
            <div><dt>Collections</dt><dd>{summary.collectionCount}</dd></div>
            <div><dt>Completed attempts</dt><dd>{summary.completedAttempts}</dd></div>
            <div><dt>Average attempt score</dt><dd>{percentage(summary.averageScore)}</dd></div>
        </dl>
        {summary.averageScore===null?<p>Complete a Practice or Exam attempt to see your average score.</p>:<p>Average of each completed attempt’s percentage, including retakes. This measures activity and attempt scores, not verified subject mastery.</p>}
        {!summary.quizCount && <p><Link href="/collections/new">Create a collection</Link>, then <Link href="/quizzes/new">import or write a quiz</Link>.</p>}
        <p><Link href="/collections">Collections and coverage</Link> · <Link href="/quizzes">My Quizzes</Link></p><h2>Recent completed attempts</h2><AttemptsTable attempts={recent.data}/>
        {shell==='dashboard'?<p><Link href="/progress">View all progress</Link></p>:recent.pageInfo.nextCursor && <Link href={`?cursor=${Buffer.from(JSON.stringify(recent.pageInfo.nextCursor)).toString('base64url')}`}>Older completed attempts</Link>}
    </>;
}
