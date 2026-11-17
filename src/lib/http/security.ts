export class HttpError extends Error {
    constructor(public code: string, public status: number, message: string, public details?: Record<string, unknown>) { super(message); }
}
export function mutationOrigin(request: Request, origin: string) { if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site')
    throw new HttpError('FORBIDDEN', 403, 'Request origin is not allowed.'); }
export async function boundedBody(request: Request, limit: number) { const size = request.headers.get('content-length'); if (size && (!/^\d+$/.test(size) || Number(size) > limit))
    throw new HttpError('PAYLOAD_TOO_LARGE', 413, 'Request is too large.'); const reader = request.body?.getReader(); if (!reader)
    return new Uint8Array(); const chunks: Uint8Array[] = []; let length = 0; try {
    while (true) {
        const { done, value } = await reader.read();
        if (done)
            break;
        length += value.length;
        if (length > limit) {
            await reader.cancel();
            throw new HttpError('PAYLOAD_TOO_LARGE', 413, 'Request is too large.');
        }
        chunks.push(value);
    }
}
finally {
    reader.releaseLock();
} const result = new Uint8Array(length); let offset = 0; for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
} return result; }
export async function jsonBody(request: Request, limit = 3 * 1024 * 1024): Promise<unknown> { if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    throw new HttpError('BAD_REQUEST', 400, 'Expected JSON.'); const raw = await boundedBody(request, limit); try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
}
catch {
    throw new HttpError('BAD_REQUEST', 400, 'Malformed JSON.');
} }
export function privateJson(value: unknown, status = 200, requestId = crypto.randomUUID()) { return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Authorization', 'X-Request-ID': requestId } }); }
export function errorResponse(error: unknown, requestId = crypto.randomUUID()) { const safe = error instanceof HttpError ? error : new HttpError('SERVICE_UNAVAILABLE', 503, 'The service is temporarily unavailable.'); const response = privateJson({ error: { code: safe.code, message: safe.message, ...(safe.details ? { details: safe.details } : {}), requestId } }, safe.status, requestId); if (safe.status === 429)
    response.headers.set('Retry-After', '60'); return response; }
