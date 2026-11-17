import type { ImportDocument } from './questions';
export const HASH_VERSION = 1;
export function canonical(value: unknown): string {
    if (value === null || typeof value === 'boolean' || typeof value === 'string')
        return JSON.stringify(value);
    if (typeof value === 'number') {
        if (!Number.isSafeInteger(value))
            throw new Error('Canonical numbers must be safe integers.');
        return String(value);
    }
    if (Array.isArray(value))
        return `[${value.map(canonical).join(',')}]`;
    if (typeof value === 'object' && value) {
        const keys = Object.keys(value).sort();
        if (keys.some(key => !/^[ -~]*$/.test(key)))
            throw new Error('Canonical keys must be ASCII.');
        return '{' + keys.map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',') + '}';
    }
    throw new Error('Unsupported canonical value.');
}
export function contentPayload(document: ImportDocument) { return { schemaVersion: document.schemaVersion, questions: document.questions.map(q => ({ text: q.text, options: q.options, correctAnswerIndex: q.correctAnswerIndex, ...(q.explanation?.trim() ? { explanation: q.explanation } : {}) })) }; }
export async function digest(kind: 'content' | 'request' | 'answers', value: unknown) { const data = new TextEncoder().encode(`quizforge:${kind}:v1\n${canonical(value)}`); return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).map(b => b.toString(16).padStart(2, '0')).join(''); }
