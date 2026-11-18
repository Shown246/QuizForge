import { validateImport, type ImportDocument } from '../../import/domain/contract';

export const GUEST_KEY = 'quizforge-guest-v1';
export const GUEST_LIFETIME = 7 * 24 * 60 * 60 * 1000;
type Item = { id: string; createdAt: number };
export type GuestCollection = Item & { name: string; description: string };
export type GuestQuiz = Item & { title: string; collectionId: string; document: ImportDocument; revision: number; versionNumber: number };
export type GuestAttempt = Item & {
    quizId: string; title: string; document: ImportDocument; revision: number;
    mode: 'practice' | 'exam'; choices: (number | null)[]; checked: number[];
    position: number; completedAt?: number;
};
export type GuestDraft = Item & { quizId?: string; baseRevision?: number; title: string; collectionId: string; source: string; accepted: boolean; document?: ImportDocument };
export type GuestWorkspace = {
    version: 1; session: string; collections: GuestCollection[]; quizzes: GuestQuiz[];
    attempts: GuestAttempt[]; draft?: GuestDraft;
    preferences: { createdAt: number; defaultMode: 'practice' | 'exam' };
};
export function newWorkspace(now = Date.now()): GuestWorkspace {
    return { version: 1, session: crypto.randomUUID(), collections: [], quizzes: [], attempts: [], preferences: { createdAt: now, defaultMode: 'practice' } };
}
const requireValue = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const validText = (value: unknown, max: number) => typeof value === 'string' && value.isWellFormed() && [...value].length <= max;
const timestamp = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const item = (value: Item) => value && typeof value.id === 'string' && /^[a-f\d-]{36}$/i.test(value.id) && timestamp(value.createdAt);
function validDocument(value: unknown): value is ImportDocument { return validateImport(value).valid; }
// Editing may temporarily leave blank text, no correct answer or no questions.
// These drafts are safe to restore, but cannot be saved or played until validated.
function validDraftDocument(value: ImportDocument) {
    return value && value.schemaVersion === 1 && (value.topic === undefined || typeof value.topic === 'string') && (value.difficulty === undefined || ['easy', 'medium', 'hard', 'mixed'].includes(value.difficulty)) && Array.isArray(value.questions) && value.questions.length <= 100 &&
        value.questions.every(q => q && typeof q.text === 'string' && (q.explanation === undefined || typeof q.explanation === 'string') &&
            Array.isArray(q.options) && q.options.length <= 6 && q.options.every(o => typeof o === 'string') && Number.isInteger(q.correctAnswerIndex) && q.correctAnswerIndex >= -1 && q.correctAnswerIndex < q.options.length);
}
/** Validate untrusted browser storage before rendering or scoring any of it. */
export function decodeWorkspace(raw: string): GuestWorkspace {
    requireValue(raw.length <= 8 * 1024 * 1024, 'Guest storage is too large.');
    try {
        const w = JSON.parse(raw) as GuestWorkspace;
        requireValue(w?.version === 1 && typeof w.session === 'string' && w.session.length === 36, 'Unsupported guest data.');
        requireValue(Array.isArray(w.collections) && Array.isArray(w.quizzes) && Array.isArray(w.attempts), 'Invalid guest data.');
        requireValue(w.collections.every(c => item(c) && validText(c.name, 120) && !!c.name.trim() && validText(c.description, 2000)), 'Invalid collection.');
        requireValue(w.quizzes.every(q => item(q) && validText(q.title, 160) && !!q.title.trim() && typeof q.collectionId === 'string' && Number.isSafeInteger(q.revision) && q.revision > 0 && Number.isSafeInteger(q.versionNumber) && q.versionNumber > 0 && validDocument(q.document)), 'Invalid quiz.');
        requireValue(w.attempts.every(a => item(a) && typeof a.quizId === 'string' && validText(a.title, 160) && Number.isSafeInteger(a.revision) && a.revision > 0 && ['practice', 'exam'].includes(a.mode) && validDocument(a.document) && Array.isArray(a.choices) && a.choices.length === a.document.questions.length && a.choices.every((choice, i) => choice === null || Number.isInteger(choice) && choice >= 0 && choice < a.document.questions[i].options.length) && Array.isArray(a.checked) && new Set(a.checked).size === a.checked.length && a.checked.every(i => Number.isInteger(i) && i >= 0 && i < a.choices.length && a.choices[i] !== null) && (a.mode === 'practice' || a.checked.length === 0) && Number.isInteger(a.position) && a.position >= 0 && a.position < a.choices.length && (a.completedAt === undefined || timestamp(a.completedAt) && a.completedAt >= a.createdAt)), 'Invalid attempt.');
        requireValue(w.preferences && timestamp(w.preferences.createdAt) && ['practice', 'exam'].includes(w.preferences.defaultMode), 'Invalid preferences.');
        if (w.draft) {
            const d = w.draft;
            requireValue(item(d) && validText(d.title, 160) && typeof d.collectionId === 'string' && typeof d.source === 'string' && d.source.length <= 2 * 1024 * 1024 && typeof d.accepted === 'boolean' && (!d.document || validDraftDocument(d.document)) && (!d.quizId || typeof d.quizId === 'string' && Number.isSafeInteger(d.baseRevision)), 'Invalid draft.');
        }
        for (const list of [w.collections, w.quizzes, w.attempts]) requireValue(new Set(list.map(i => i.id)).size === list.length, 'Duplicate guest records.');
        return w;
    } catch { throw new Error('Guest data could not be restored. Clear guest data to start fresh.'); }
}
/** Fixed creation deadlines: edits, checks, submissions and visits never extend them. */
export function pruneWorkspace(w: GuestWorkspace, now = Date.now()): GuestWorkspace {
    const alive = (v: { createdAt: number }) => v.createdAt <= now && now < v.createdAt + GUEST_LIFETIME;
    w.collections = w.collections.filter(alive);
    w.quizzes = w.quizzes.filter(alive);
    // A newer quiz survives its collection expiring, without extending either deadline.
    if (w.quizzes.some(q => !w.collections.some(c => c.id === q.collectionId))) {
        const recovered: GuestCollection = { id: crypto.randomUUID(), createdAt: now, name: 'Recovered quizzes', description: 'Quizzes whose original collection expired.' };
        w.collections.push(recovered);
        w.quizzes.forEach(q => { if (!w.collections.some(c => c.id === q.collectionId)) q.collectionId = recovered.id; });
    }
    w.attempts = w.attempts.filter(a => alive(a) && w.quizzes.some(q => q.id === a.quizId));
    if (w.draft && (!alive(w.draft) || w.draft.quizId && !w.quizzes.some(q => q.id === w.draft!.quizId))) delete w.draft;
    if (!alive(w.preferences)) w.preferences = { createdAt: now, defaultMode: 'practice' };
    return w;
}
export function saveCollection(w: GuestWorkspace, name: string, description: string, id?: string, now = Date.now()) {
    requireValue(validText(name, 120) && name.trim() && validText(description, 2000), 'Enter a name of up to 120 characters and a description of up to 2,000 characters.');
    requireValue(!w.collections.some(c => c.id !== id && c.name.trim().normalize('NFC').toLowerCase() === name.trim().normalize('NFC').toLowerCase()), 'A collection with this name already exists.');
    const current = id ? w.collections.find(c => c.id === id) : undefined;
    requireValue(!id || current, 'This collection expired or was deleted.');
    if (current) { current.name = name.trim(); current.description = description; return current.id; }
    const collection = { id: crypto.randomUUID(), createdAt: now, name: name.trim(), description };
    w.collections.push(collection); return collection.id;
}
export function deleteCollection(w: GuestWorkspace, id: string) {
    requireValue(!w.quizzes.some(q => q.collectionId === id), 'Move or delete this collection’s quizzes first.');
    w.collections = w.collections.filter(c => c.id !== id);
}
export function saveQuiz(w: GuestWorkspace, draft: GuestDraft, now = Date.now()) {
    requireValue(validText(draft.title, 160) && draft.title.trim(), 'Enter a quiz title of up to 160 characters.');
    requireValue(draft.document && validDocument(draft.document), 'Review and correct the quiz questions before saving.');
    requireValue(w.collections.some(c => c.id === draft.collectionId), 'Choose an existing collection.');
    const current = w.quizzes.find(q => q.id === draft.quizId);
    requireValue(!draft.quizId || current && current.revision === draft.baseRevision, 'This quiz changed, expired or was deleted. Copy your draft and reopen it.');
    const quiz: GuestQuiz = { id: current?.id ?? crypto.randomUUID(), createdAt: current?.createdAt ?? now, title: draft.title.trim(), collectionId: draft.collectionId, document: structuredClone(draft.document!), revision: (current?.revision ?? 0) + 1, versionNumber: (current?.versionNumber ?? 0) + 1 };
    w.quizzes = [...w.quizzes.filter(q => q.id !== quiz.id), quiz]; delete w.draft; return quiz.id;
}
export function deleteQuiz(w: GuestWorkspace, id: string) {
    w.quizzes = w.quizzes.filter(q => q.id !== id); w.attempts = w.attempts.filter(a => a.quizId !== id);
    if (w.draft?.quizId === id) delete w.draft;
}
export function startAttempt(w: GuestWorkspace, quizId: string, mode: GuestAttempt['mode'], now = Date.now()) {
    const q = w.quizzes.find(q => q.id === quizId); requireValue(q, 'This quiz expired or was deleted.');
    const a: GuestAttempt = { id: crypto.randomUUID(), createdAt: now, quizId, title: q!.title, document: structuredClone(q!.document), revision: q!.versionNumber, mode, choices: q!.document.questions.map(() => null), checked: [], position: 0 };
    w.attempts.push(a); return a.id;
}
export function updateAttempt(w: GuestWorkspace, id: string, action: { type: 'select'; position: number; choice: number | null } | { type: 'navigate'; position: number } | { type: 'check'; position: number; choice: number | null } | { type: 'submit'; confirmUnanswered: boolean }, now = Date.now()) {
    const a = w.attempts.find(a => a.id === id); requireValue(a, 'This attempt expired or was deleted.');
    if (a!.completedAt !== undefined) { requireValue(action.type === 'submit', 'This attempt is already complete.'); return; }
    if (action.type === 'navigate' || action.type === 'select') {
        requireValue(Number.isInteger(action.position) && action.position >= 0 && action.position < a!.choices.length, 'Invalid question.');
        if (action.type === 'navigate') a!.position = action.position;
        else {
            requireValue(!a!.checked.includes(action.position), 'This answer is checked and locked.');
            requireValue(action.choice === null || Number.isInteger(action.choice) && action.choice >= 0 && action.choice < a!.document.questions[action.position].options.length, 'Invalid answer.');
            a!.choices[action.position] = action.choice;
        }
    } else if (action.type === 'check') {
        requireValue(a!.mode === 'practice' && Number.isInteger(action.position) && action.position >= 0 && action.position < a!.choices.length && action.choice !== null, 'Choose an answer in Practice before checking.');
        requireValue(a!.choices[action.position] === action.choice, 'This answer changed in another tab. Review it before checking.');
        if (!a!.checked.includes(action.position)) a!.checked.push(action.position);
    } else {
        requireValue(action.confirmUnanswered || a!.choices.every(c => c !== null), 'Confirm submission with unanswered questions.');
        a!.completedAt = now;
    }
}
export function result(a: GuestAttempt) {
    const total = a.choices.length;
    const correct = a.choices.filter((choice, i) => choice === a.document.questions[i].correctAnswerIndex).length;
    const unanswered = a.choices.filter(choice => choice === null).length;
    return { total, correct, unanswered, incorrect: total - correct - unanswered, percentage: 100 * correct / total };
}
export function progress(w: GuestWorkspace) {
    const completed = w.attempts.filter(a => a.completedAt !== undefined);
    return { completed: completed.length, average: completed.length ? completed.reduce((sum, a) => sum + result(a).percentage, 0) / completed.length : null };
}
