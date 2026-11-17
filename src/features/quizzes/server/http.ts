import 'server-only';
import { quizOperation } from './service';
import { appOrigin } from '../../../lib/config/server';
import { errorResponse, HttpError, jsonBody, mutationOrigin, privateJson } from '../../../lib/http/security';
import { uuid } from '../../collections/domain/validation';
import { validateImport } from '../../import/domain/contract';
import type { Json } from '../../../lib/db/database.types';
import { recordOutcome } from '../../operations/server/metrics';
export function checkedId(id: string) { if (!uuid.test(id)) throw new HttpError('NOT_FOUND', 404, 'Resource unavailable.'); return id; }
export async function quizMutation(request: Request, operation: 'create' | 'patch' | 'version' | 'import-started', id?: string) {
    const requestId = crypto.randomUUID(); const startedAt = Date.now(); let status = 503;
    try {
        mutationOrigin(request, appOrigin());
        if (id) checkedId(id);
        const value = await jsonBody(request);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError('BAD_REQUEST', 400, 'Expected an object.');
        const input = value as Record<string, Json>;
        if ((operation === 'create' && typeof input.collectionId !== 'string') || (operation === 'version' && typeof input.baseVersionId !== 'string') || (operation === 'import-started' && typeof input.importSessionId !== 'string')) throw new HttpError('INVALID_CONTENT', 422, 'A required identifier is missing.');
        const allowed = operation === 'create' ? ['title','collectionId','document','importSessionId'] : operation === 'patch' ? ['title','collectionId','topic','difficulty','expectedRevision'] : operation === 'version' ? ['document','expectedRevision','baseVersionId'] : ['importSessionId'];
        if (Object.keys(input).some(k => !allowed.includes(k))) throw new HttpError('INVALID_CONTENT', 422, 'Unknown fields.');
        for (const [field, maximum] of [['title', 160], ['topic', 200]] as const) {
            const value = input[field];
            if ((operation === 'create' && field === 'title') || value !== undefined && value !== null) {
                if (typeof value !== 'string' || !value.trim() || [...value].length > maximum || !value.isWellFormed()) throw new HttpError('INVALID_CONTENT', 422, `Check the ${field}.`);
            }
            if (field === 'title' && value === null) throw new HttpError('INVALID_CONTENT', 422, 'A title is required.');
        }
        if (input.difficulty !== undefined && input.difficulty !== null && !['easy','medium','hard','mixed'].includes(input.difficulty as string)) throw new HttpError('INVALID_CONTENT', 422, 'Invalid difficulty.');
        const key = request.headers.get('Idempotency-Key');
        if (operation !== 'import-started' && (!key || !uuid.test(key))) throw new HttpError('BAD_REQUEST', 400, 'A UUID retry key is required.');
        for (const field of ['collectionId','baseVersionId','importSessionId']) if (input[field] !== undefined && (typeof input[field] !== 'string' || !uuid.test(input[field]))) throw new HttpError('INVALID_CONTENT', 422, 'Invalid identifier.');
        if (operation === 'create' || operation === 'version') {
            const valid = validateImport(input.document);
            if (!valid.valid) throw new HttpError('INVALID_CONTENT', 422, valid.issues.map(i => `${i.path}: ${i.message}`).join(' ').slice(0, 2000));
        }
        if (operation === 'patch' || operation === 'version') if (!Number.isSafeInteger(input.expectedRevision) || Number(input.expectedRevision) < 1) throw new HttpError('INVALID_CONTENT', 422, 'A revision is required.');
        const result = await quizOperation({ ...input, operation, ...(id ? { id } : {}), ...(key && operation !== 'import-started' ? { key } : {}) }, request.headers.get('X-QuizForge-Account'));
        status = operation === 'create' ? 201 : 200; return privateJson(result, status, requestId);
    } catch (error) { const response = errorResponse(error, requestId); status = response.status; return response; }
    finally { if (operation !== 'import-started') recordOutcome('quiz_save', status, requestId, startedAt); }
}
