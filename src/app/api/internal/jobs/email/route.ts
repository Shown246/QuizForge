import { timingSafeEqual } from 'node:crypto';
import { deliverBatch } from '../../../../../features/email/server/worker';
import { boundedBody, HttpError, errorResponse, privateJson } from '../../../../../lib/http/security';
import { operationalClient } from '../../../../../features/operations/server/client';
export const runtime = 'nodejs';
export const maxDuration = 30;
export async function POST(request: Request) {
    let authenticated = false;
    try {
        const secret = process.env.EMAIL_WORKER_SECRET;
        const actual = Buffer.from(request.headers.get('authorization') ?? '');
        const expected = Buffer.from(`Bearer ${secret}`);
        if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new HttpError('UNAUTHENTICATED', 401, 'Worker authentication required.');
        authenticated = true;
        await boundedBody(request, 1024);
        const data = await deliverBatch();
        const heartbeat = await operationalClient().rpc('quizforge_mail_heartbeat', { input: { success: true } });
        if (heartbeat.error) throw new Error('Worker heartbeat unavailable.');
        return privateJson({ data });
    } catch (error) {
        if (authenticated) { try { await operationalClient().rpc('quizforge_mail_heartbeat', { input: { success: false } }); } catch { /* Preserve the original safe failure. */ } }
        return errorResponse(error);
    }
}
