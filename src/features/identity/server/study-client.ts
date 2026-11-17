import 'server-only';
import {cookies} from 'next/headers';
import {callerClient} from '../../../lib/auth/server';
import {HttpError} from '../../../lib/http/security';

// Authenticate the signed caller once, then let the restricted study RPC's
// transaction enforce current verification, deletion, recovery and ownership.
// Do not substitute cookie user metadata or a privileged operational client.
// Profile/reauthentication flows still use their fresh Auth user lookup.
export async function studyClient(expectedOwner?:string|null){
    const client=await callerClient();
    const {data,error}=await client.auth.getClaims();
    const subject=data?.claims.sub;
    if(error || typeof subject!=='string' || !subject || data?.claims.role!=='authenticated')throw new HttpError('UNAUTHENTICATED',401,'Sign in to continue.');
    if((await cookies()).has('qf-recovery'))throw new HttpError('RECOVERY_REQUIRED',403,'Finish resetting your password, then sign in.');
    if(expectedOwner && expectedOwner!==subject)throw new HttpError('ACCOUNT_CHANGED',409,'The signed-in account changed. Reload before continuing.');
    return client;
}
