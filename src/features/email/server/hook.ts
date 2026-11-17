import 'server-only';
import { createHash } from 'node:crypto';
import { Webhook } from 'standardwebhooks';
import { appOrigin } from '../../../lib/config/server';
import { encryptPayload } from '../../../lib/email/crypto';
import { accountMessage } from '../../../lib/email/template';
import { HttpError } from '../../../lib/http/security';
import { operationalClient } from '../../operations/server/client';
import { rpcError } from '../../../lib/db/errors';
import { isEmailTokenHash } from '../../../lib/auth/tokens';

export async function enqueueHook(raw: Uint8Array, headers: Headers) {
    const configured = process.env.AUTH_EMAIL_HOOK_SECRET;
    if (!configured) throw new HttpError('SERVICE_UNAVAILABLE', 503, 'Email hook is not configured.');
    const secret = configured.replace(/^v1,whsec_/, '').replace(/^whsec_/, '');
    const eventId = headers.get('webhook-id') ?? '';
    const timestamp = headers.get('webhook-timestamp') ?? '';
    if (!/^[0-9]{10}$/.test(timestamp) || eventId.length > 256) throw new HttpError('FORBIDDEN', 403, 'Invalid hook signature.');
    let event: { user?: { id?: string; email?: string }; email_data?: { email_action_type?: string; token_hash?: string; redirect_to?: string } };
    try { event = new Webhook(secret).verify(Buffer.from(raw), Object.fromEntries(headers)) as typeof event; }
    catch { throw new HttpError('FORBIDDEN', 403, 'Invalid hook signature.'); }
    const user = event?.user, data = event?.email_data;
    // Supabase resend({type:'signup'}) emits signup, not a separate resend action.
    if (!user || !data || !['signup', 'recovery'].includes(data.email_action_type ?? '') || !/^[a-f0-9-]{36}$/i.test(user.id ?? '') || !/^[^\s@<>\r\n]+@[^\s@<>\r\n]+$/.test(user.email ?? '') || (user.email?.length ?? 0) > 254 || !isEmailTokenHash(data.token_hash)) {
        throw new HttpError('INVALID_CONTENT', 422, 'Unsupported email event.');
    }
    // Ignore provider-supplied destinations. Only the configured callback is used.
    const digest = createHash('sha256').update(raw).digest('hex');
    const action = data.email_action_type as 'signup' | 'recovery';
    const payload = accountMessage(appOrigin(), user.email!, data.token_hash!, action);
    const encrypted = encryptPayload(payload, `${eventId}:${digest}`);
    const { error, data: result } = await operationalClient().rpc('quizforge_mail', { input: { operation: 'enqueue', eventId, digest, action, subjectId: user.id!, ...encrypted, expiresAt: new Date((Number(timestamp) + 3600) * 1000).toISOString() } });
    if (error) throw rpcError(error);
    if ((result as { error?: string })?.error) throw new HttpError('SERVICE_UNAVAILABLE', 503, 'Email capacity temporarily unavailable. Retry shortly.');
}
