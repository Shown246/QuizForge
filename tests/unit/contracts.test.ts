import { describe, it, expect } from 'vitest';
import example from '../../docs/quizforge-import.example.json';
import hashFixtures from '../fixtures/hash-v1.json';
import { validateImport, codePoints } from '../../src/features/import/domain/contract';
import { parseImport } from '../../src/features/import/domain/parse';
import { canonical, contentPayload, digest } from '../../src/lib/validation/canonical';
const question = { text: 'à¦¬à¦¾à¦‚à¦²à¦¾ ðŸ˜€', options: ['à¦à¦•', 'à¦¦à§à¦‡'], correctAnswerIndex: 0 };
describe('canonical import contract', () => {
    it('accepts the published example and 1/100, rejects 0/101 questions', () => { expect(validateImport(example).valid).toBe(true); for (const n of [0, 1, 100, 101])
        expect(validateImport({ schemaVersion: 1, questions: Array.from({ length: n }, () => question) }).valid).toBe(n === 1 || n === 100); });
    it('enforces each option count and zero-based integer boundary without coercion', () => { for (const n of [1, 2, 6, 7])
        for (const index of [-1, 0, n - 1, n, 0.5, '0']) {
            const q = { ...question, options: Array.from({ length: n }, (_, i) => String(i)), correctAnswerIndex: index };
            expect(validateImport({ schemaVersion: 1, questions: [q] }).valid).toBe(n >= 2 && n <= 6 && typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < n);
        } });
    it('preserves Unicode and compares NFC/trim case-sensitively', () => { expect(codePoints('ðŸ˜€')).toBe(1); expect(validateImport({ schemaVersion: 1, questions: [{ ...question, options: ['Ã©', ' e\u0301 '] }] }).valid).toBe(false); expect(validateImport({ schemaVersion: 1, questions: [{ ...question, options: ['A', 'a'] }] }).valid).toBe(true); });
    it('rejects unknown fields, blanks and overlong fields; limits displayed issues', () => { expect(validateImport({ ...example, owner_id: 'x' }).valid).toBe(false); for (const text of ['\u00a0', 'x'.repeat(10001)])
        expect(validateImport({ schemaVersion: 1, questions: [{ ...question, text }] }).valid).toBe(false); const invalid = validateImport({ schemaVersion: 1, questions: Array.from({ length: 100 }, () => ({ text: '', options: [], correctAnswerIndex: -1 })) }); expect(invalid.total).toBeGreaterThan(50); expect(invalid.issues).toHaveLength(50); });
    it('rejects raw byte/depth limits before parsing', () => { expect(parseImport(' '.repeat(2097153)).errors.length).toBeGreaterThan(0); expect(parseImport('['.repeat(13) + '0' + ']'.repeat(13)).errors[0].message).toContain('depth'); });
    it('measures the exact canonical UTF-8 byte boundary', () => { const questions = Array.from({ length: 100 }, () => ({ text: 'x'.repeat(10000), options: ['a'.repeat(400), 'b'.repeat(400)], correctAnswerIndex: 0, explanation: 'y'.repeat(10000) })); const doc = { schemaVersion: 1 as const, questions }; let remaining = 2097152 - new TextEncoder().encode(canonical(contentPayload(doc))).length; for (const q of questions) {
        const added = Math.min(1600, remaining);
        q.options[0] += 'a'.repeat(added);
        remaining -= added;
        if (!remaining)
            break;
    } expect(remaining).toBe(0); expect(validateImport(doc).valid).toBe(true); questions[99].options[1] += 'b'; expect(validateImport(doc).valid).toBe(false); });
});
describe('reviewable parsing', () => {
    it('requires explicit repair acceptance and preserves strings/offsets', () => { const source = '\ufeff```json\n' + JSON.stringify({ ...example, title: '// literal /* text */ ,}' }, null, 2).replace('"schemaVersion": 1,', '"schemaVersion": 1, // comment') + '\n```'; const draft = parseImport(source); expect(draft.errors).toEqual([]); expect(draft.requiresAcceptance).toBe(true); expect(draft.document).toBeUndefined(); expect(draft.repairs[0].offset).toBe(source.indexOf('// comment')); expect(parseImport(source, true).document?.title).toBe('// literal /* text */ ,}'); });
    it('accepts only comments/trailing commas, rejects guessing and duplicate keys', () => { const source = JSON.stringify(example).replace(/}$/, ',}'); expect(parseImport(source, true).document).toBeDefined(); for (const source of ['{"schemaVersion":1,"schemaVersion":1,"questions":[]}', "{'schemaVersion':1}", '{schemaVersion:1}', JSON.stringify(example).slice(0, -1), JSON.stringify(example) + ' /* unfinished', '```js\n{}\n```'])
        expect(parseImport(source, true).errors.length).toBeGreaterThan(0); });
});
describe('hash specification', () => {
    it('serializes shared SQL/TypeScript fixtures as valid JSON', () => { for (const value of hashFixtures)
        expect(JSON.parse(canonical(value))).toEqual(value); });
    it('orders object keys, preserves arrays, omits blank explanations and metadata', async () => { expect(canonical({ b: 2, a: 1 })).toBe('{"a":1,"b":2}'); expect(await digest('request', { a: 1, b: 2 })).toBe(await digest('request', { b: 2, a: 1 })); expect(await digest('answers', [0, 1])).not.toBe(await digest('answers', [1, 0])); expect(contentPayload({ schemaVersion: 1, title: 'ignored', questions: [{ ...question, explanation: '  ' }] })).toEqual({ schemaVersion: 1, questions: [question] }); });
});
