import { boundedBody, errorResponse } from '../../../../lib/http/security';
import { enqueueHook } from '../../../../features/email/server/hook';
export const runtime = 'nodejs';
export async function POST(request: Request) {
    try { await enqueueHook(await boundedBody(request, 65_536), request.headers); return new Response('{}', { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }); }
    catch (error) { return errorResponse(error); }
}
