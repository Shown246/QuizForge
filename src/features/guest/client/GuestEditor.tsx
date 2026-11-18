'use client';
import { useState } from 'react';
import { QuestionEditor } from '../../import/client/QuestionEditor';
import { Prompt } from '../../import/client/Prompt';
import { useImportValidation } from '../../import/client/useImportValidation';
import { editable, external, type EditableQuestion } from '../../import/domain/editor';
import { bytes, MAX_BYTES, validateImport } from '../../import/domain/contract';
import type { GuestCollection, GuestDraft } from '../domain/workspace';

export function GuestEditor({ initial, collections, persist, save, cancel }: {
    initial: GuestDraft; collections: GuestCollection[];
    persist: (draft: GuestDraft) => Promise<boolean>; save: (draft: GuestDraft) => Promise<boolean>; cancel: () => void;
}) {
    const [draft, setDraft] = useState(initial);
    const [questions, setQuestions] = useState<EditableQuestion[] | null>(() => initial.quizId && initial.document ? editable(initial.document.questions) : null);
    const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('');
    const editing = !!draft.quizId;
    const { parsed, pending, failed } = useImportValidation(draft.source, !editing || draft.accepted);
    const validation = editing && draft.document ? validateImport(draft.document) : null;
    const importReady = !!parsed?.document && collections.some(c => c.id === draft.collectionId);
    async function update(change: Partial<GuestDraft>) {
        const next = { ...draft, ...change }; setDraft(next);
        await persist(next);
    }
    return <section aria-label="Guest quiz editor"><h1>{draft.quizId ? 'Edit quiz' : 'Import quiz'}</h1><Prompt/>
        <p>Drafts and quizzes stay in this browser for seven days from their own creation. Saving an existing quiz keeps its original expiration.</p>
        <p role="status">{notice}</p>
        <fieldset disabled={busy}><legend>Quiz details</legend>
            <label>Quiz title<input value={draft.title} placeholder={editing ? undefined : parsed?.document?.title ?? 'Imported quiz'} onChange={e => void update({ title: e.target.value })}/></label>
            <label>Collection<select value={draft.collectionId} onChange={e => void update({ collectionId: e.target.value })}><option value="">Choose a collection</option>{collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {!editing && !collections.length && <p>Create a collection from Guest navigation, then return to your quiz draft.</p>}
            <label>JSON source<textarea aria-label="JSON source" rows={10} spellCheck={false} value={draft.source} onChange={e => {
                if (bytes(e.target.value) > MAX_BYTES) { setNotice('Import exceeds 2 MiB. Existing source retained.'); return; }
                setQuestions(null); void update({ source: e.target.value, accepted: false, document: undefined });
            }}/></label>
            {pending && <p role="status">Validating import…</p>}{failed && <p role="alert">Background validation is unavailable. Copy your source before refreshing.</p>}
            {parsed && <>{parsed.total > 0 && <><p role="status">Fix the JSON source to continue. {parsed.total} issues ({parsed.errors.length} shown).</p><ul>{parsed.errors.map((error, i) => <li key={i}>{error.message} (offset {error.offset})</li>)}</ul></>}
                {editing ? <>
                {!!parsed.repairs.length && <><p>{parsed.repairs.length} proposed repairs. Review the corrected JSON before accepting.</p><details><summary>Corrected JSON</summary><pre>{parsed.corrected}</pre></details>{!draft.accepted && <button onClick={() => void update({ accepted: true })}>Accept repairs</button>}</>}
                <button disabled={!parsed.document} onClick={() => {
                    if (!parsed.document) return;
                    setQuestions(editable(parsed.document.questions)); void update({ document: parsed.document, title: draft.title || parsed.document.title || '' });
                }}>Replace questions from JSON</button></> : parsed.document && <p role="status">{parsed.repairs.length > 0 ? 'JSON repaired by removing comments or trailing commas. ' : ''}{parsed.document.questions.length === 1 ? '1 question' : `${parsed.document.questions.length} questions`} ready for Practice.</p>}</>}
        </fieldset>
        {editing && draft.document && <fieldset disabled={busy}><legend>Quiz metadata</legend>
            <label>Topic<input maxLength={200} value={draft.document.topic ?? ''} onChange={e => void update({ document: { ...draft.document!, topic: e.target.value || undefined } })}/></label>
            <label>Difficulty<select value={draft.document.difficulty ?? ''} onChange={e => void update({ document: { ...draft.document!, difficulty: (e.target.value || undefined) as typeof draft.document.difficulty } })}><option value="">Unspecified</option>{(['easy', 'medium', 'hard', 'mixed'] as const).map(value => <option key={value}>{value}</option>)}</select></label>
        </fieldset>}
        {questions && <><QuestionEditor questions={questions} disabled={busy} onChange={next => {
            setQuestions(next); void update({ document: { ...draft.document!, schemaVersion: 1, questions: external(next) } });
        }}/><ul>{validation?.issues.map((issue, i) => <li key={i}>{issue.path}: {issue.message}</li>)}</ul>
            <button disabled={busy || !validation?.valid || !draft.title.trim() || !draft.collectionId} onClick={async () => {
                setBusy(true); await save(draft); setBusy(false);
            }}>Save quiz</button></>}
        {!editing && <button disabled={busy || !importReady} onClick={async () => {
            if (!parsed?.document) return;
            setBusy(true);
            try { await save({ ...draft, title: draft.title.trim() || parsed.document.title || 'Imported quiz', document: parsed.document }); }
            finally { setBusy(false); }
        }}>Save and start Practice</button>}
        {editing && <details><summary>Copy draft for recovery</summary><textarea aria-label="Copy draft for recovery" readOnly rows={6} value={draft.document ? JSON.stringify(draft.document, null, 2) : draft.source}/></details>}
        <button disabled={busy} onClick={cancel}>Back to library</button>
    </section>;
}
