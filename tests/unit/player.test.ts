import { describe, expect, it } from 'vitest';
import type { CheckedFeedback, InProgressAttempt } from '../../src/features/attempts/contracts/attempt';
import { orderedAnswers, playerReducer, reconcile, scorePercent, validRecovery } from '../../src/features/attempts/domain/player';
const attempt: InProgressAttempt = { id: 'attempt', quizId: 'quiz', versionId: 'version', versionNumber: 1, title: 'Title', mode: 'practice', status: 'in_progress', startedAt: '', expiresAt: '', questions: [{ id: 'one', position: 1, text: 'Q1', options: ['A','B'] }, { id: 'two', position: 2, text: 'Q2', options: ['A','B'] }] };
describe('player local state and recovery', () => {
    it('keeps selections through navigation, explicit nulls and frozen pending submissions', () => {
        let state = reconcile(attempt, []); state = playerReducer(state, { type: 'select', questionId: 'one', choice: 1 }); state = playerReducer(state, { type: 'navigate', position: 1 });
        expect(orderedAnswers(attempt, state)).toEqual([{ questionId: 'one', selectedOptionIndex: 1 }, { questionId: 'two', selectedOptionIndex: null }]);
        state = playerReducer(state, { type: 'freeze', submission: { answers: orderedAnswers(attempt, state), confirmUnanswered: true } });
        expect(playerReducer(state, { type: 'select', questionId: 'one', choice: 0 })).toEqual(state);
        const feedback = [{ questionId: 'one', selectedOptionIndex: 0 } as CheckedFeedback]; expect(reconcile(attempt, feedback, state).choices.one).toBe(0); expect(reconcile(attempt, feedback, state).pending).toEqual(state.pending);
    });
    it('rejects mismatched, malformed and answer-bearing recovery envelopes', () => {
        const value = { ...reconcile(attempt, []), attemptId: attempt.id, versionId: attempt.versionId, updatedAt: new Date().toISOString() };
        expect(validRecovery(value, attempt)).toBe(true);
        for (const bad of [{ ...value, versionId: 'new' }, { ...value, choices: { one: 5, two: null } }, { ...value, choices: { one: null } }, { ...value, position: -1 }, { ...value, correctAnswerIndex: 0 }, { ...value, pending: { answers: [], confirmUnanswered: true } }]) expect(validRecovery(bad, attempt)).toBe(false);
    });
    it('formats stored integer outcomes consistently without rounding before division', () => { expect(scorePercent(2,5)).toBe('40%'); expect(scorePercent(1,3)).toBe('33.3%'); expect(scorePercent(0,5)).toBe('0%'); expect(scorePercent(3,3)).toBe('100%'); });
});
