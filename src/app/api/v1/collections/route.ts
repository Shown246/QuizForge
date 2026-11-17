import { collectionOperation } from '../../../../features/collections/server/service';
import { appOrigin } from '../../../../lib/config/server';
import { HttpError, errorResponse, jsonBody, mutationOrigin, privateJson } from '../../../../lib/http/security';
import { collectionInput, decodeCursor } from '../../../../features/collections/domain/validation';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
    try {
        const url = new URL(request.url); const limit = Number(url.searchParams.get('limit') ?? 20);
        if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new HttpError('BAD_REQUEST', 400, 'Limit must be between 1 and 50.');
        const cursor = decodeCursor(url.searchParams.get('cursor'));
        return privateJson(await collectionOperation({ operation: 'list', limit, ...(cursor ? { cursor } : {}) }));
    } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request) {
    try {
        mutationOrigin(request, appOrigin());
        const input = collectionInput(await jsonBody(request), request.headers.get('Idempotency-Key'), 'create');
        return privateJson(await collectionOperation({ ...input, operation: 'create' }, request.headers.get('X-QuizForge-Account')), 201);
    } catch (error) { return errorResponse(error); }
}
