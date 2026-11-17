import { timingSafeEqual } from 'node:crypto';
import { maintenanceBatch } from '../../../../../features/operations/server/maintenance';
import { operationalClient } from '../../../../../features/operations/server/client';
import { boundedBody, errorResponse, HttpError, privateJson } from '../../../../../lib/http/security';
export const runtime = 'nodejs';
export const maxDuration = 30;
export async function POST(request: Request) {
    let authenticated = false;
    try {
        const secret = process.env.MAINTENANCE_WORKER_SECRET; const actual = Buffer.from(request.headers.get('authorization') ?? ''); const expected = Buffer.from(`Bearer ${secret}`);
        if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new HttpError('UNAUTHENTICATED', 401, 'Worker authentication required.');
        authenticated = true; await boundedBody(request, 1024);
        const result = await maintenanceBatch();
        return privateJson({ data: result }, result.failed ? 503 : 200);
    } catch (error) {
        if (authenticated) { try { await operationalClient().rpc('quizforge_maintenance', { input: { operation: 'heartbeat', success: false } }); } catch { /* Preserve safe failure. */ } }
        return errorResponse(error);
    }
}
