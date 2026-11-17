import 'server-only';
import { cookies } from 'next/headers';
import { callerClient } from '../../../lib/auth/server';
import { currentAccount } from './account';
import { verifyProof } from './proof';
import { HttpError } from '../../../lib/http/security';
export async function requireRecentReauthentication() {
    const account = await currentAccount();
    const client = await callerClient();
    const claims = await client.auth.getClaims();
    const session = claims.data?.claims.session_id;
    if (typeof session !== 'string' || !verifyProof((await cookies()).get('qf-reauth')?.value, account.id, session, 'deletion')) {
        throw new HttpError('REAUTHENTICATION_REQUIRED', 403, 'Confirm your password again before requesting deletion.');
    }
    return account;
}
