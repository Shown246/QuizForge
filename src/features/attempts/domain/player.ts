import type { Answer, CheckedFeedback, InProgressAttempt, Submission } from '../contracts/attempt';
export type PlayerState = { choices: Record<string, number | null>; position: number; pending?: Submission };
export type PlayerAction = { type: 'select'; questionId: string; choice: number | null } | { type: 'navigate'; position: number } | { type: 'freeze'; submission: Submission } | { type: 'release' } | { type: 'reconcile'; attempt: InProgressAttempt; checked: CheckedFeedback[]; local?: PlayerState };
export function reconcile(attempt: InProgressAttempt, checked: CheckedFeedback[], local?: PlayerState): PlayerState {
    const choices: Record<string, number | null> = {};
    for (const q of attempt.questions) { const choice = local?.choices[q.id]; choices[q.id] = typeof choice === 'number' && Number.isInteger(choice) && choice >= 0 && choice < q.options.length ? choice : null; }
    for (const f of checked) choices[f.questionId] = f.selectedOptionIndex;
    return { choices, position: Math.max(0, Math.min(local?.position ?? 0, attempt.questions.length - 1)), ...(local?.pending ? { pending: local.pending } : {}) };
}
export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
    switch (action.type) {
        case 'select': return state.pending ? state : { ...state, choices: { ...state.choices, [action.questionId]: action.choice } };
        case 'navigate': return { ...state, position: action.position };
        case 'freeze': return state.pending ? state : { ...state, pending: action.submission };
        case 'release': return { ...state, pending: undefined };
        case 'reconcile': return reconcile(action.attempt, action.checked, action.local ?? state);
    }
}
export function orderedAnswers(attempt: InProgressAttempt, state: PlayerState): Answer[] { return attempt.questions.map(q => ({ questionId: q.id, selectedOptionIndex: state.choices[q.id] ?? null })); }
export function scorePercent(correct: number, total: number) { return `${Number((100 * correct / total).toFixed(1))}%`; }
export type Recovery = PlayerState & { attemptId: string; versionId: string; updatedAt: string };
export function validRecovery(value: unknown, attempt: InProgressAttempt): value is Recovery {
    if (!value || typeof value !== 'object') return false;
    const r = value as Recovery;
    if (Object.keys(r).some(k => !['attemptId','versionId','updatedAt','choices','position','pending'].includes(k))) return false;
    if (r.attemptId !== attempt.id || r.versionId !== attempt.versionId || typeof r.updatedAt !== 'string' || !Number.isFinite(Date.parse(r.updatedAt)) || !Number.isInteger(r.position) || r.position < 0 || r.position >= attempt.questions.length || !r.choices || typeof r.choices !== 'object' || Array.isArray(r.choices)) return false;
    const validAnswers = (answers: Answer[]) => Array.isArray(answers) && answers.length === attempt.questions.length && answers.every((a, i) => a && Object.keys(a).every(k => ['questionId','selectedOptionIndex'].includes(k)) && a.questionId === attempt.questions[i].id && (a.selectedOptionIndex === null || Number.isInteger(a.selectedOptionIndex) && a.selectedOptionIndex >= 0 && a.selectedOptionIndex < attempt.questions[i].options.length));
    if (Object.keys(r.choices).length !== attempt.questions.length || !validAnswers(attempt.questions.map(q => ({ questionId: q.id, selectedOptionIndex: r.choices[q.id] })))) return false;
    return !r.pending || typeof r.pending.confirmUnanswered === 'boolean' && Object.keys(r.pending).every(k => ['answers','confirmUnanswered'].includes(k)) && validAnswers(r.pending.answers);
}
