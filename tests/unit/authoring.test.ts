import { describe, expect, it, vi } from 'vitest';
import { editable, external, move, removeOption } from '../../src/features/import/domain/editor';
import { parseImport } from '../../src/features/import/domain/parse';
import { validateImport } from '../../src/features/import/domain/contract';
import { allowTabWrites, blockTabWrites, loadTab, saveTab } from '../../src/lib/storage/tab';
import example from '../../docs/quizforge-import.example.json';
describe('authoring contracts', () => {
    it('keeps correct-option identity through reorder and requires replacement on removal', () => {
        const [q] = editable([{ text: 'Q', options: ['A','B','C'], correctAnswerIndex: 1 }]);
        const reordered = { ...q, options: move(q.options, 1, -1) };
        expect(external([reordered])[0].correctAnswerIndex).toBe(0);
        const removed = removeOption(reordered, q.correctId!); expect(removed.correctId).toBeNull();
        expect(validateImport({ schemaVersion: 1, questions: external([removed]) }).valid).toBe(false);
    });
    it('validates the worked example, requires explicit repairs and preserves string contents', () => {
        expect(validateImport(example).valid).toBe(true);
        const raw = '```json\n' + JSON.stringify(example).replace(/}$/, ',/* review */}') + '\n```';
        const review = parseImport(raw); expect(review.document).toBeUndefined(); expect(review.original).toBe(raw); expect(review.repairs).toHaveLength(2);
        expect(parseImport(raw, true).document).toEqual(example);
        const duplicates = '{' + Array.from({ length: 60 }, () => '"a":0').join(',') + '}';
        const result = parseImport(duplicates); expect(result.total).toBe(59); expect(result.errors).toHaveLength(50);
    });
    it('automatically repairs JSON formatting while preserving the quiz content and answer index', () => {
        const document = { schemaVersion: 1, questions: [{ text: 'Is "/* text */" a comment?', options: ['https://example.invalid', 'Only outside strings'], correctAnswerIndex: 1 }] };
        const source = JSON.stringify(document).replace(/}$/, ', /* formatting only */ }');
        const repaired = parseImport(source, true);
        expect(repaired.repairs.map(repair => repair.kind)).toEqual(['comment', 'trailing-comma']);
        expect(repaired.document).toEqual(document);
        expect(parseImport(source.slice(0, -1), true).document).toBeUndefined();
        expect(parseImport(JSON.stringify(document).replace('"correctAnswerIndex":1', '"correctAnswerIndex":2'), true).document).toBeUndefined();
    });
    it('isolates owners and handles corrupt, oversized and unavailable tab storage', () => {
        const data = new Map<string, string>(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k,v), removeItem: (k: string) => data.delete(k) });
        const valid = (v: unknown): v is string => typeof v === 'string';
        expect(saveTab('draft', 'a', 'private')).toBe(true); expect(loadTab('draft', 'a', valid).value).toBe('private'); expect(loadTab('draft', 'b', valid).value).toBeUndefined();
        data.set('draft','{'); expect(loadTab('draft','a',valid).discarded).toBe(true); expect(data.has('draft')).toBe(false);
        vi.stubGlobal('sessionStorage', { setItem: () => { throw new Error('quota'); }, getItem: () => { throw new Error('unavailable'); } });
        expect(saveTab('draft','a','private')).toBe(false); expect(loadTab('draft','a',valid).unavailable).toBe(true); vi.unstubAllGlobals();
    });
    it('blocks late draft writes after account invalidation until an authenticated workspace opens',()=>{
        const setItem=vi.fn();vi.stubGlobal('sessionStorage',{setItem});
        try {blockTabWrites();expect(saveTab('draft','owner','late response')).toBe(false);expect(setItem).not.toHaveBeenCalled();allowTabWrites('new-owner');expect(saveTab('draft','owner','late other-account response')).toBe(false);expect(saveTab('draft','new-owner','new workspace')).toBe(true);}
        finally {allowTabWrites();vi.unstubAllGlobals();}
    });
});
