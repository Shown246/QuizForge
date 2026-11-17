import { collectionOperation } from '../../../../../features/collections/server/service';
import { collectionInput, uuid } from '../../../../../features/collections/domain/validation';
import { appOrigin } from '../../../../../lib/config/server';
import { HttpError, errorResponse, jsonBody, mutationOrigin, privateJson } from '../../../../../lib/http/security';
type Context = { params: Promise<{ id: string }> };
export const dynamic = 'force-dynamic';
async function identifier(context: Context) { const { id } = await context.params; if (!uuid.test(id)) throw new HttpError('NOT_FOUND', 404, 'Resource unavailable.'); return id; }
export async function GET(_request: Request, context: Context) {
    try { return privateJson(await collectionOperation({ operation: 'detail', id: await identifier(context) })); } catch (error) { return errorResponse(error); }
}
async function mutate(request: Request, context: Context, operation: 'patch' | 'delete') {
    try {
        mutationOrigin(request, appOrigin());
        const id = await identifier(context);
        const input = collectionInput(await jsonBody(request), request.headers.get('Idempotency-Key'), operation);
        const result = await collectionOperation({ ...input, operation, id }, request.headers.get('X-QuizForge-Account'));
        return operation === 'delete' ? new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } }) : privateJson(result);
    } catch (error) { return errorResponse(error); }
}
export const PATCH = (request: Request, context: Context) => mutate(request, context, 'patch');
export const DELETE = (request: Request, context: Context) => mutate(request, context, 'delete');
