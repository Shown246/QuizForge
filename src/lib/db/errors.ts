import { HttpError } from '../http/security';
const conflicts = new Set(['EDIT_CONFLICT','IDEMPOTENCY_CONFLICT','QUIZ_UPDATED','ANSWER_LOCKED','NOT_COMPLETED','ATTEMPT_ALREADY_COMPLETED','UNANSWERED_CONFIRMATION_REQUIRED']);
export function rpcError(error: { code?: string; message?: string }): HttpError {
    const known: Record<string, [number, string]> = { PT401: [401, 'UNAUTHENTICATED'], PT403: [403, error.message === 'CHECK_NOT_ALLOWED' ? 'CHECK_NOT_ALLOWED' : 'ACCOUNT_UNAVAILABLE'], PT404: [404, 'NOT_FOUND'], PT409: [409, conflicts.has(error.message ?? '') ? error.message! : 'IDEMPOTENCY_CONFLICT'], PT410: [410, 'ATTEMPT_EXPIRED'], PT422: [422, 'INVALID_CONTENT'], PT429: [429, 'RATE_LIMITED'] };
    const [status, code] = known[error.code ?? ''] ?? [503, 'SERVICE_UNAVAILABLE'];
    const messages: Record<string, string> = { SERVICE_UNAVAILABLE: 'The service is temporarily unavailable.', NOT_FOUND: 'Resource unavailable.', EDIT_CONFLICT: 'This item changed. Reload the latest version before saving.', QUIZ_UPDATED: 'This quiz has a newer version. Review it before starting again.', ATTEMPT_EXPIRED: 'This unfinished attempt expired. Start a new attempt.', NOT_COMPLETED: 'Submit this attempt before opening its results.', ATTEMPT_ALREADY_COMPLETED: 'This attempt is already completed. Open the saved result.' };
    return new HttpError(code, status, messages[code] ?? 'The request could not be completed.');
}
