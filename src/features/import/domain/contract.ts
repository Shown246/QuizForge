import validate from '../generated/schema.cjs';
import type { ImportDocument } from '../../../lib/validation/questions';
import { canonical, contentPayload } from '../../../lib/validation/canonical';
export type { ImportDocument, Question } from '../../../lib/validation/questions';
export type Issue = {
    path: string;
    message: string;
};
export const MAX_BYTES = 2 * 1024 * 1024;
export const bytes = (value: string) => new TextEncoder().encode(value).length;
export const codePoints = (value: string) => Array.from(value).length;
const pathOf = (path: string) => path.split('/').slice(1).map((part, i) => /^\d+$/.test(part) ? `[${part}]` : `${i ? '.' : ''}${part.replace(/~1/g, '/').replace(/~0/g, '~')}`).join('');
export function validateImport(input: unknown): {
    valid: boolean;
    issues: Issue[];
    total: number;
} {
    const issues: Issue[] = [];
    let serialized: string;
    try {
        serialized = JSON.stringify(input);
    }
    catch {
        return { valid: false, issues: [{ path: '', message: 'Expected JSON data.' }], total: 1 };
    }
    if (typeof serialized !== 'string')
        issues.push({ path: '', message: 'Expected JSON data.' });
    if (!validate(input))
        for (const error of validate.errors ?? [])
            issues.push({ path: pathOf(error.instancePath), message: error.message ?? 'Invalid value.' });
    else {
        const doc = input as ImportDocument;
        if (bytes(canonical(contentPayload(doc))) > MAX_BYTES)
            issues.push({ path: '', message: 'Canonical question content exceeds 2 MiB.' });
        const strings = [doc.title, doc.topic, ...doc.questions.flatMap(q => [q.text, q.explanation, ...q.options])];
        if (strings.some(value => value !== undefined && !value.isWellFormed()))
            issues.push({ path: '', message: 'Text must contain well-formed Unicode.' });
        doc.questions.forEach((q, i) => { const seen = new Set<string>(); q.options.forEach((option, j) => { const normalized = option.normalize('NFC').trim(); if (seen.has(normalized))
            issues.push({ path: `questions[${i}].options[${j}]`, message: 'Options must be distinct after NFC normalization and trimming.' }); seen.add(normalized); }); });
    }
    return { valid: issues.length === 0, issues: issues.slice(0, 50), total: issues.length };
}
