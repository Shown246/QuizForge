import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeWorkspace, deleteCollection, deleteQuiz, GUEST_KEY, GUEST_LIFETIME, newWorkspace, progress, pruneWorkspace, result, saveCollection, saveQuiz, startAttempt, updateAttempt, type GuestDraft } from '../../src/features/guest/domain/workspace';
import { clearGuestData, guestTransaction, readGuest } from '../../src/features/guest/client/storage';

const now = 1_800_000_000_000;
const question = { text: 'Which?', options: ['A', 'B'], correctAnswerIndex: 1, explanation: 'B is correct.' };
function fixture() {
    const w = newWorkspace(now); const collectionId = saveCollection(w, 'Study', '', undefined, now);
    const draft: GuestDraft = { id: crypto.randomUUID(), createdAt: now, title: 'Quiz', collectionId, source: '', accepted: false, document: { schemaVersion: 1, questions: [question, question] } };
    const quizId = saveQuiz(w, draft, now); return { w, quizId, collectionId, draft };
}
afterEach(() => vi.unstubAllGlobals());
describe('guest study rules', () => {
    it('locks Practice checks and scores selected unchecked and unanswered choices exactly once', () => {
        const { w, quizId } = fixture(); const id = startAttempt(w, quizId, 'practice', now);
        updateAttempt(w, id, { type: 'select', position: 0, choice: 1 }, now);
        updateAttempt(w, id, { type: 'check', position: 0, choice: 1 }, now);
        expect(() => updateAttempt(w, id, { type: 'select', position: 0, choice: 0 }, now)).toThrow('locked');
        expect(() => updateAttempt(w, id, { type: 'submit', confirmUnanswered: false }, now)).toThrow('Confirm');
        updateAttempt(w, id, { type: 'submit', confirmUnanswered: true }, now + 1);
        updateAttempt(w, id, { type: 'submit', confirmUnanswered: true }, now + 2);
        expect(w.attempts[0].completedAt).toBe(now + 1);
        expect(result(w.attempts[0])).toEqual({ total: 2, correct: 1, incorrect: 0, unanswered: 1, percentage: 50 });
        expect(() => updateAttempt(w, id, { type: 'check', position: 0, choice: 1 })).toThrow('complete');
    });
    it('permits Exam revisions and rejects checking before submission', () => {
        const { w, quizId } = fixture(); const id = startAttempt(w, quizId, 'exam', now);
        expect(() => updateAttempt(w, id, { type: 'check', position: 0, choice: 1 }, now)).toThrow('Practice');
        updateAttempt(w, id, { type: 'select', position: 0, choice: 0 }, now);
        updateAttempt(w, id, { type: 'select', position: 0, choice: 1 }, now);
        updateAttempt(w, id, { type: 'select', position: 1, choice: 0 }, now);
        updateAttempt(w, id, { type: 'submit', confirmUnanswered: false }, now);
        expect(result(w.attempts[0])).toMatchObject({ correct: 1, incorrect: 1, unanswered: 0 });
    });
    it('checks the displayed question even when another tab navigates, and rejects stale choices', () => {
        const { w, quizId } = fixture(); const id = startAttempt(w, quizId, 'practice', now);
        updateAttempt(w, id, { type: 'select', position: 0, choice: 1 }, now);
        updateAttempt(w, id, { type: 'navigate', position: 1 }, now);
        updateAttempt(w, id, { type: 'check', position: 0, choice: 1 }, now);
        expect(w.attempts[0].checked).toEqual([0]);
        updateAttempt(w, id, { type: 'select', position: 1, choice: 0 }, now);
        expect(() => updateAttempt(w, id, { type: 'check', position: 1, choice: 1 }, now)).toThrow('another tab');
        expect(w.attempts[0].checked).toEqual([0]);
    });
    it('pins question/title snapshots through edits, detects stale saves and preserves creation deadlines', () => {
        const { w, quizId, draft } = fixture(); startAttempt(w, quizId, 'practice', now);
        saveQuiz(w, { ...draft, quizId, baseRevision: 1, title: 'Edited', document: { schemaVersion: 1, questions: [{ ...question, correctAnswerIndex: 0 }] } }, now + 100);
        expect(w.quizzes[0]).toMatchObject({ title: 'Edited', revision: 2, createdAt: now });
        expect(w.attempts[0]).toMatchObject({ title: 'Quiz', revision: 1 });
        expect(w.attempts[0].document.questions[0].correctAnswerIndex).toBe(1);
        expect(() => saveQuiz(w, { ...draft, quizId, baseRevision: 1 })).toThrow('changed');
        expect(pruneWorkspace(w, now + GUEST_LIFETIME).quizzes).toHaveLength(0);
    });
    it('expires records at the exact fixed deadline, resets preferences and discards stale drafts', () => {
        const { w, quizId, draft } = fixture(); startAttempt(w, quizId, 'exam', now); w.draft = draft;
        w.preferences.defaultMode = 'exam';
        expect(pruneWorkspace(structuredClone(w), now + GUEST_LIFETIME - 1).attempts).toHaveLength(1);
        const expired = pruneWorkspace(w, now + GUEST_LIFETIME);
        expect(expired).toMatchObject({ collections: [], quizzes: [], attempts: [], preferences: { defaultMode: 'practice', createdAt: now + GUEST_LIFETIME } });
        expect(expired.draft).toBeUndefined();
    });
    it('retains younger quizzes when a collection expires and expires attempts with their quiz', () => {
        const { w, quizId } = fixture(); w.quizzes[0].createdAt += 1000;
        const id = startAttempt(w, quizId, 'exam', now + 1500);
        const pruned = pruneWorkspace(w, now + GUEST_LIFETIME);
        expect(pruned.collections[0].name).toBe('Recovered quizzes');
        expect(pruned.quizzes[0].collectionId).toBe(pruned.collections[0].id);
        expect(pruned.attempts[0].id).toBe(id);
        expect(pruneWorkspace(pruned, now + 1000 + GUEST_LIFETIME).attempts).toHaveLength(0);
    });
    it('prevents deleting nonempty collections and deletes quiz history with the quiz', () => {
        const { w, quizId, collectionId } = fixture(); startAttempt(w, quizId, 'practice', now);
        expect(() => deleteCollection(w, collectionId)).toThrow('Move or delete');
        deleteQuiz(w, quizId); deleteCollection(w, collectionId);
        expect(w).toMatchObject({ collections: [], quizzes: [], attempts: [] });
    });
    it('uses the arithmetic mean of exact percentages and ignores unfinished attempts', () => {
        const { w, quizId } = fixture(); w.quizzes[0].document.questions = [question];
        const first = startAttempt(w, quizId, 'exam', now); updateAttempt(w, first, { type: 'select', position: 0, choice: 1 }, now); updateAttempt(w, first, { type: 'submit', confirmUnanswered: false }, now);
        w.quizzes[0].document.questions = Array.from({ length: 9 }, () => question);
        const second = startAttempt(w, quizId, 'exam', now); updateAttempt(w, second, { type: 'select', position: 0, choice: 1 }, now); updateAttempt(w, second, { type: 'submit', confirmUnanswered: true }, now);
        startAttempt(w, quizId, 'exam', now);
        expect(progress(w).completed).toBe(2); expect(progress(w).average).toBeCloseTo(55.5555555);
    });
    it('rejects corrupt, invalid or incompatible persisted data and restores incomplete editing safely', () => {
        const { w, draft } = fixture();
        for (const raw of ['{', JSON.stringify({ ...w, version: 2 }), JSON.stringify({ ...w, attempts: [{ ...w.attempts[0], mode: 'bad' }] }), JSON.stringify({ ...w, quizzes: [{ ...w.quizzes[0], document: { schemaVersion: 1, questions: [] } }] })]) expect(() => decodeWorkspace(raw)).toThrow();
        w.draft = { ...draft, document: { schemaVersion: 1, questions: [{ text: '', options: [], correctAnswerIndex: -1 }] } };
        expect(decodeWorkspace(JSON.stringify(w)).draft?.document?.questions[0].text).toBe('');
        expect(() => saveQuiz(w, w.draft!)).toThrow('correct');
    });
});

describe('guest browser storage', () => {
    function browser() {
        const data = new Map<string, string>();
        vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) });
        let pending = Promise.resolve();
        vi.stubGlobal('navigator', { locks: { request: (_: string, action: () => unknown) => { const task = pending.then(action); pending = task.then(() => {}, () => {}); return task; } } });
        vi.stubGlobal('window', { dispatchEvent: vi.fn() });
        return data;
    }
    it('restores work across reloads, serializes concurrent tabs and fences stale writes after clearing', async () => {
        browser(); const { workspace } = await guestTransaction(undefined, () => {});
        await Promise.all([guestTransaction(workspace.session, w => saveCollection(w, 'A', '')), guestTransaction(workspace.session, w => saveCollection(w, 'B', ''))]);
        expect(readGuest()?.collections.map(c => c.name)).toEqual(['A', 'B']);
        clearGuestData(); expect(readGuest()).toBeUndefined();
        await expect(guestTransaction(workspace.session, w => saveCollection(w, 'Lost tab', ''))).rejects.toThrow('cleared');
        expect(readGuest()).toBeUndefined();
    });
    it('does not claim a successful save when browser storage is full', async () => {
        const data = browser(); const { workspace } = await guestTransaction(undefined, () => {}); const original = data.get(GUEST_KEY);
        vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key), setItem: () => { throw new Error('Quota'); } });
        await expect(guestTransaction(workspace.session, w => saveCollection(w, 'A', ''))).rejects.toThrow('not saved');
        expect(data.get(GUEST_KEY)).toBe(original);
    });
});
