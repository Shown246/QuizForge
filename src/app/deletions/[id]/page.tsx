import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { deletionOperation } from '../../../features/operations/server/deletion';
import { DeletionStatus } from '../../../features/operations/client/DeletionStatus';
import type { DeletionJob } from '../../../features/operations/contracts/deletion';
import { attemptId } from '../../../features/attempts/server/http';
import { HttpError } from '../../../lib/http/security';
export const dynamic = 'force-dynamic';
export default async function Page({params}:{params:Promise<{id:string}>}) {
    const account=await requirePageAccount(); let job: DeletionJob;
    try {job=(await deletionOperation({operation:'status',id:attemptId((await params).id)}) as unknown as {data:DeletionJob}).data;} catch(error) {if(error instanceof HttpError && error.status===404) notFound();throw error;}
    return <><SessionBoundary owner={account.id}/><h1>Quiz deletion</h1><DeletionStatus initial={job}/><p><Link href="/quizzes">My Quizzes</Link> Â· <Link href="/progress">Progress</Link> Â· <Link href="/collections">Collections</Link></p></>;
}
