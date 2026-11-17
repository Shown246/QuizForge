import { requirePageAccount } from '../../../features/identity/server/account';
import { SessionBoundary } from '../../../features/identity/client/SessionBoundary';
import { CollectionForm } from '../../../features/collections/client/CollectionForm';
export const dynamic = 'force-dynamic';
export default async function Page() { const account = await requirePageAccount(); return <><SessionBoundary owner={account.id}/><h1>Create collection</h1><CollectionForm owner={account.id}/></>; }
