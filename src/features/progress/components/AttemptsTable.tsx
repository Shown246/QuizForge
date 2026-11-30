import Link from 'next/link';
import { LocalTime } from '../../../components/LocalTime';
import { scorePercent } from '../../attempts/domain/player';
import type { CompletedAttempt } from '../../attempts/contracts/attempt';
export function AttemptsTable({ attempts }: { attempts: CompletedAttempt[] }) {
    if (!attempts.length) return <p>No completed attempts yet. <Link href="/quizzes">Choose a quiz</Link> to begin.</p>;
    return <div className="table-frame" role="region" aria-label="Completed attempts table" tabIndex={0}><table><caption>Completed attempts</caption><thead><tr><th scope="col">Quiz and result</th><th scope="col">Mode / version</th><th scope="col">Score</th><th scope="col">Completed</th></tr></thead><tbody>{attempts.map(a => <tr key={a.id}><td><Link href={`/attempts/${a.id}/results`}>{a.title}</Link></td><td>{a.mode} / v{a.versionNumber}</td><td>{scorePercent(a.correctCount, a.totalCount)} ({a.correctCount}/{a.totalCount})</td><td><LocalTime value={a.completedAt}/></td></tr>)}</tbody></table></div>;
}
