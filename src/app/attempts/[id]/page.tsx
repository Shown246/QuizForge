import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { attemptOperation } from '../../../features/attempts/server/service';
import { attemptId } from '../../../features/attempts/server/http';
import type { AttemptRead } from '../../../features/attempts/contracts/attempt';
import { Player } from '../../../features/attempts/client/Player';
import { ClearRecovery } from '../../../features/attempts/client/ClearRecovery';
import { HttpError } from '../../../lib/http/security';
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const account = await requirePageAccount(); const { id } = await params;
    let read: AttemptRead;
    try { read = await attemptOperation({ operation: 'read', id: attemptId(id) }) as unknown as AttemptRead; }
    catch (error) {
        if (error instanceof HttpError && [403,404,410].includes(error.status)) return <><SessionBoundary owner={account.id}/><ClearRecovery owner={account.id} id={id}/><h1>Attempt unavailable</h1><p role="alert">{error.message} Local recovery data was cleared.</p><Link href="/quizzes">Back to My Quizzes</Link></>;
        throw error;
    }
    if (read.data.status === 'completed') redirect(`/attempts/${id}/results`);
    return <><SessionBoundary owner={account.id}/><Player owner={account.id} initial={read.data} {...('checked' in read ? { initialChecked: read.checked ?? [] } : {})}/></>;
}
