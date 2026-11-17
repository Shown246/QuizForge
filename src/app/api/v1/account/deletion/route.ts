import { cookies } from 'next/headers';
import { callerClient } from '../../../../../lib/auth/server';
import { appOrigin } from '../../../../../lib/config/server';
import { verifyProof } from '../../../../../features/identity/server/proof';
import { operationalClient } from '../../../../../features/operations/server/client';
import { uuid } from '../../../../../features/collections/domain/validation';
import { rpcError } from '../../../../../lib/db/errors';
import { errorResponse, HttpError, jsonBody, mutationOrigin, privateJson } from '../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
    try {
        mutationOrigin(request,appOrigin());
        const body = await jsonBody(request,1024) as { confirm?: unknown };
        const key = request.headers.get('Idempotency-Key');
        if (!key || !uuid.test(key) || !body || Array.isArray(body) || Object.keys(body).some(k => k!=='confirm') || body.confirm!==true) throw new HttpError('INVALID_CONTENT',422,'Explicit confirmation and a UUID retry key are required.');
        const client = await callerClient(); const user = await client.auth.getUser(); const claims = await client.auth.getClaims(); const session = claims.data?.claims.session_id; const jar = await cookies();
        if (user.error || !user.data.user) throw new HttpError('UNAUTHENTICATED',401,'Sign in to continue.');
        const owner = user.data.user.id;
        if (request.headers.get('X-QuizForge-Account') && request.headers.get('X-QuizForge-Account') !== owner) throw new HttpError('ACCOUNT_CHANGED',409,'The signed-in account changed. Reload before continuing.');
        // Proof is session-bound. Checking identity without currentAccount also
        // permits a matching retry after the profile has been marked deleting.
        if (!user.data.user.email_confirmed_at || jar.has('qf-recovery') || typeof session!=='string' || !verifyProof(jar.get('qf-reauth')?.value,owner,session,'deletion')) throw new HttpError('REAUTHENTICATION_REQUIRED',403,'Confirm your password again before requesting deletion.');
        const result = await operationalClient().rpc('quizforge_account_delete',{input:{ownerId:owner,key,confirm:true}});
        if (result.error) throw rpcError(result.error);
        await client.auth.signOut({scope:'local'}); jar.delete('qf-reauth'); jar.delete('qf-recovery');
        return privateJson(result.data,202);
    } catch (error) { return errorResponse(error); }
}
