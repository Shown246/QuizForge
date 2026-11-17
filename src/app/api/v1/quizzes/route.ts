import { quizOperation } from '../../../../features/quizzes/server/service';
import { quizMutation, checkedId } from '../../../../features/quizzes/server/http';
import { decodeCursor } from '../../../../features/collections/domain/validation';
import { errorResponse, HttpError, privateJson } from '../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export const POST = (request: Request) => quizMutation(request, 'create');
export async function GET(request: Request) {
    try {
        const url = new URL(request.url); const limit = Number(url.searchParams.get('limit') ?? 20);
        if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new HttpError('BAD_REQUEST', 400, 'Invalid limit.');
        const collectionId = url.searchParams.get('collectionId'); const cursor = decodeCursor(url.searchParams.get('cursor'));
        return privateJson(await quizOperation({ operation: 'list', limit, ...(collectionId ? { collectionId: checkedId(collectionId) } : {}), ...(cursor ? { cursor } : {}) }));
    } catch (error) { return errorResponse(error); }
}
