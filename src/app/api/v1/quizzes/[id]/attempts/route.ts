import { attemptMutation, attemptId, historyParams } from '../../../../../../features/attempts/server/http';
import { attemptOperation } from '../../../../../../features/attempts/server/service';
import { errorResponse, privateJson } from '../../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { return attemptMutation(request, (await context.params).id, 'start'); }
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
    try { return privateJson(await attemptOperation({ operation: 'history', id: attemptId((await context.params).id), ...historyParams(new URL(request.url).searchParams) })); } catch (error) { return errorResponse(error); }
}
