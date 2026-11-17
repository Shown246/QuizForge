import { HttpError } from '../../../lib/http/security';
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function collectionInput(value: unknown, key: string | null, operation: 'create' | 'patch' | 'delete') {
    const invalid = () => new HttpError('INVALID_CONTENT', 422, 'Check the collection name, description and revision.');
    if (!key || !uuid.test(key) || !value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
    const input = value as Record<string, unknown>;
    const allowed = operation === 'create' ? ['name', 'description'] : operation === 'patch' ? ['name', 'description', 'expectedRevision'] : ['expectedRevision'];
    if (Object.keys(input).some(key => !allowed.includes(key))) throw invalid();
    if (operation !== 'delete' && (typeof input.name !== 'string' || !input.name.trim() || [...input.name].length > 120 || !input.name.isWellFormed())) throw invalid();
    if (input.description !== undefined && input.description !== null && (typeof input.description !== 'string' || [...input.description].length > 2000 || !input.description.isWellFormed())) throw invalid();
    if (operation !== 'create' && (!Number.isSafeInteger(input.expectedRevision) || Number(input.expectedRevision) < 1)) throw invalid();
    return { key, ...(operation !== 'delete' ? { name: input.name as string, description: (input.description ?? null) as string | null } : {}), ...(operation !== 'create' ? { expectedRevision: input.expectedRevision as number } : {}) };
}
export function decodeCursor(raw: string | null) {
    if (!raw) return undefined;
    try {
        if (raw.length > 512) throw new Error();
        const value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        if (!uuid.test(value.id) || typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt))) throw new Error();
        return { id: value.id as string, createdAt: value.createdAt as string };
    } catch { throw new HttpError('BAD_REQUEST', 400, 'Invalid page cursor.'); }
}
