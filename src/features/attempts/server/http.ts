import 'server-only';
import { appOrigin } from '../../../lib/config/server';
import { errorResponse, HttpError, jsonBody, mutationOrigin, privateJson } from '../../../lib/http/security';
import { uuid } from '../../collections/domain/validation';
import { attemptOperation } from './service';
import type { Json } from '../../../lib/db/database.types';
import { recordOutcome } from '../../operations/server/metrics';
export function attemptId(id: string) { if (!uuid.test(id)) throw new HttpError('NOT_FOUND', 404, 'Resource unavailable.'); return id; }
export async function attemptMutation(request: Request, id: string, operation: 'start' | 'check' | 'submit') {
    const requestId = crypto.randomUUID(); const startedAt = Date.now(); let status = 503;
    try {
        mutationOrigin(request, appOrigin()); attemptId(id);
        const raw = await jsonBody(request, 65536);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError('BAD_REQUEST', 400, 'Expected an object.');
        const body = raw as Record<string, Json>;
        const fields = operation === 'start' ? ['mode','expectedVersionId'] : operation === 'check' ? ['questionId','selectedOptionIndex'] : ['answers','confirmUnanswered'];
        const invalid = () => { throw new HttpError('INVALID_CONTENT', 422, 'Invalid attempt request.'); };
        if (Object.keys(body).some(k => !fields.includes(k)) || fields.some(k => !(k in body))) invalid();
        const index = (n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 5;
        let key: string | null = null;
        if (operation === 'start') {
            key = request.headers.get('Idempotency-Key');
            if (!key || !uuid.test(key)) throw new HttpError('BAD_REQUEST', 400, 'A UUID retry key is required.');
            if (!['practice','exam'].includes(body.mode as string) || typeof body.expectedVersionId !== 'string' || !uuid.test(body.expectedVersionId)) invalid();
        } else if (operation === 'check') {
            if (typeof body.questionId !== 'string' || !uuid.test(body.questionId) || !index(body.selectedOptionIndex)) invalid();
        } else {
            if (typeof body.confirmUnanswered !== 'boolean' || !Array.isArray(body.answers) || body.answers.length < 1 || body.answers.length > 100) invalid();
            for (const a of body.answers as Json[]) if (!a || typeof a !== 'object' || Array.isArray(a) || Object.keys(a).some(k => !['questionId','selectedOptionIndex'].includes(k)) || typeof a.questionId !== 'string' || !uuid.test(a.questionId) || !('selectedOptionIndex' in a) || a.selectedOptionIndex !== null && !index(a.selectedOptionIndex)) invalid();
        }
        const result = await attemptOperation({ ...body, operation, id, ...(key ? { key } : {}) }, request.headers.get('X-QuizForge-Account'));
        status = operation === 'start' ? 201 : 200; return privateJson(result, status, requestId);
    } catch (error) { const response = errorResponse(error, requestId); status = response.status; return response; }
    finally { if (operation !== 'start') recordOutcome(operation === 'submit' ? 'attempt_submit' : 'attempt_check', status, requestId, startedAt); }
}
export async function attemptRead(id: string, operation: 'read' | 'results') {
    try { return privateJson(await attemptOperation({ operation, id: attemptId(id) })); } catch (error) { return errorResponse(error); }
}
export function historyParams(search: URLSearchParams) {
    const limit = Number(search.get('limit') ?? 20);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new HttpError('BAD_REQUEST', 400, 'Invalid limit.');
    let cursor;
    if (search.get('cursor')) {
        if (search.get('cursor')!.length>512) throw new HttpError('BAD_REQUEST',400,'Invalid cursor.');
        try { cursor = JSON.parse(Buffer.from(search.get('cursor')!, 'base64url').toString('utf8')); } catch { throw new HttpError('BAD_REQUEST', 400, 'Invalid cursor.'); }
        if (!cursor || typeof cursor.completedAt !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(cursor.completedAt) || !Number.isFinite(Date.parse(cursor.completedAt)) || typeof cursor.id !== 'string' || !uuid.test(cursor.id) || Object.keys(cursor).some(k => !['completedAt','id'].includes(k))) throw new HttpError('BAD_REQUEST', 400, 'Invalid cursor.');
    }
    return { limit, ...(cursor ? { cursor } : {}) };
}
