import 'server-only';
import { appOrigin } from '../../../lib/config/server';
import { errorResponse, HttpError, jsonBody, mutationOrigin, privateJson } from '../../../lib/http/security';
import { uuid } from '../../collections/domain/validation';
import { attemptId } from '../../attempts/server/http';
import { deletionOperation } from './deletion';
export async function deleteQuiz(request: Request, id: string) {
    try {
        mutationOrigin(request,appOrigin()); attemptId(id);
        const body = await jsonBody(request,2048) as { expectedRevision?: unknown; confirm?: unknown };
        const key = request.headers.get('Idempotency-Key');
        if (!key || !uuid.test(key)) throw new HttpError('BAD_REQUEST',400,'A UUID retry key is required.');
        if (!body || Array.isArray(body) || Object.keys(body).some(k => !['expectedRevision','confirm'].includes(k)) || body.confirm !== true || !Number.isSafeInteger(body.expectedRevision) || Number(body.expectedRevision)<1) throw new HttpError('INVALID_CONTENT',422,'Confirm deletion and provide the current revision.');
        return privateJson(await deletionOperation({ operation:'delete',id,key,expectedRevision:Number(body.expectedRevision),confirm:true },request.headers.get('X-QuizForge-Account')),202);
    } catch (error) { return errorResponse(error); }
}
