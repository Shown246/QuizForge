'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useImportValidation } from './useImportValidation';
import { bytes, MAX_BYTES, validateImport, type ImportDocument } from '../domain/contract';
import { editable, external, type EditableQuestion } from '../domain/editor';
import { QuestionEditor } from './QuestionEditor';
import { Prompt } from './Prompt';
import { uuid } from '../../collections/domain/validation';
import { draftKey } from '../../identity/client/invalidation';
import { discardTab, loadTab, saveTab } from '../../../lib/storage/tab';
import type { Quiz } from '../../quizzes/server/service';
import styles from './Authoring.module.css';
type SavedQuiz = Pick<Quiz, 'id' | 'versionId'>;
type Pending = { key: string; body: { title?: string; collectionId?: string; document: ImportDocument; expectedRevision?: number; baseVersionId?: string; importSessionId?: string }; saved?: SavedQuiz };
type Draft = { source: string; accepted: boolean; questions: EditableQuestion[] | null; title: string; collectionId: string; pending: Pending | null; importSession: { id: string; last: number } | null; revision: number; versionId: string };
function validDraft(value: unknown): value is Draft {
    try {
        const d = value as Draft;
        return !!d && typeof d.source === 'string' && bytes(d.source) <= MAX_BYTES && typeof d.accepted === 'boolean' && typeof d.title === 'string' && typeof d.collectionId === 'string' && Number.isSafeInteger(d.revision) && typeof d.versionId === 'string' &&
            (d.importSession === null || (typeof d.importSession.id === 'string' && typeof d.importSession.last === 'number')) &&
            (d.pending === null || (typeof d.pending.key === 'string' && validateImport(d.pending.body.document).valid &&
                (d.pending.saved === undefined || (uuid.test(d.pending.saved.id) && uuid.test(d.pending.saved.versionId))))) &&
            (d.questions === null || (Array.isArray(d.questions) && d.questions.length <= 100 && d.questions.every(q => typeof q.id === 'string' && typeof q.text === 'string' && typeof q.explanation === 'string' && (q.correctId === null || typeof q.correctId === 'string') && Array.isArray(q.options) && q.options.length <= 6 && q.options.every(o => typeof o.id === 'string' && typeof o.text === 'string'))));
    } catch { return false; }
}
export function Authoring({ owner, collections, initialCollection = '', quiz }: { owner: string; collections: { id: string; name: string }[]; initialCollection?: string; quiz?: Quiz }) {
    const router = useRouter(); const key = draftKey(owner, 'import', quiz?.id ?? 'new');
    const defaultCollection = initialCollection || (collections.length === 1 ? collections[0].id : '');
    const [draft, setDraft] = useState<Draft>({ source: '', accepted: false, questions: quiz?.document ? editable(quiz.document.questions) : null, title: quiz?.title ?? '', collectionId: quiz?.collectionId ?? defaultCollection, pending: null, importSession: null, revision: quiz?.revision ?? 1, versionId: quiz?.versionId ?? '' });
    const [ready, setReady] = useState(false); const [storage, setStorage] = useState(true); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false);
    const sourceDetails=useRef<HTMLDetailsElement>(null);
    const largeSource=useMemo(()=>bytes(draft.source)>256*1024,[draft.source]);
    useEffect(()=>{if(ready && largeSource && !sourceDetails.current?.open)sourceDetails.current?.querySelector('summary')?.focus();},[ready,largeSource]);
    useEffect(() => {
        const loaded = loadTab(key, owner, validDraft);
        // Hydration deliberately restores only this owner's bounded tab envelope.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (loaded.value) { setDraft({ ...loaded.value, collectionId: loaded.value.collectionId || defaultCollection }); setDirty(true); }
        setStorage(!loaded.unavailable); setReady(true);
    }, [key, owner, defaultCollection]);
    useEffect(() => { if (ready && dirty && !saveTab(key, owner, draft)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setStorage(false);
    } }, [draft, ready, dirty, key, owner]);
    useEffect(() => {
        const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
        const navigate = (e: MouseEvent) => { const a = (e.target as Element).closest?.('a'); if (dirty && a && a.target !== '_blank' && !e.ctrlKey && !e.metaKey && !window.confirm('Leave this page with unsaved work? Your draft is retained where tab storage is available.')) { e.preventDefault(); e.stopPropagation(); } };
        window.addEventListener('beforeunload', warn); document.addEventListener('click', navigate, true);
        const invalidate=()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',navigate,true);};
        window.addEventListener('quizforge:invalidate',invalidate);
        return () => {window.removeEventListener('quizforge:invalidate',invalidate);window.removeEventListener('beforeunload', warn); document.removeEventListener('click', navigate, true); };
    }, [dirty]);
    function update(change: Partial<Draft>) { setDirty(true); setDraft(d => ({ ...d, ...change })); }
    function acceptSource(source:string){
        if(bytes(source)>MAX_BYTES){setNotice('Import exceeds 2 MiB. Existing source retained.');return false;}
        update({source,accepted:false,questions:null,importSession:quiz?null:importActivity()});return true;
    }
    function importActivity() {
        const now = Date.now(); const session = !draft.importSession || now - draft.importSession.last > 30 * 60 * 1000 ? { id: crypto.randomUUID(), last: now } : { ...draft.importSession, last: now };
        if (session.id !== draft.importSession?.id) void fetch('/api/v1/activity/import-started', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-QuizForge-Account': owner }, body: JSON.stringify({ importSessionId: session.id }) }).catch(() => {});
        return session;
    }
    const {parsed,pending:validating,failed:validationUnavailable}=useImportValidation(draft.source,!quiz || draft.accepted);
    const importTitle = draft.title.trim() || parsed?.document?.title || 'Imported quiz';
    const canonicalDocument=useMemo<ImportDocument>(()=>({schemaVersion:1,questions:external(draft.questions??[])}),[draft.questions]);
    const validation=useMemo(()=>validateImport(canonicalDocument),[canonicalDocument]);
    const recoveryValue=useMemo(()=>quiz && dirty?JSON.stringify(draft.questions?canonicalDocument:{source:draft.source},null,2):'',[quiz,dirty,draft.questions,canonicalDocument,draft.source]);
    const largeRecovery=useMemo(()=>bytes(recoveryValue)>256*1024,[recoveryValue]);
    const savedQuiz = draft.pending?.saved;
    function finish(path: string) {
        discardTab(key); setDirty(false); setDraft(d => ({ ...d, pending: null })); router.push(path); router.refresh();
    }
    async function save() {
        let pending = draft.pending;
        if (!pending) {
            const document = quiz ? canonicalDocument : parsed?.document;
            if (!document) return;
            const body = quiz ? { document, expectedRevision: draft.revision, baseVersionId: draft.versionId } :
                { title: importTitle, collectionId: draft.collectionId, document, ...(draft.importSession ? { importSessionId: draft.importSession.id } : {}) };
            pending = { key: crypto.randomUUID(), body };
            update({ pending });
        }
        const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': pending.key, 'X-QuizForge-Account': owner };
        let saved = pending.saved;
        setBusy(true); setNotice(saved ? 'Starting Practice…' : 'Saving…');
        try {
            if (!saved) {
                const response = await fetch(quiz ? `/api/v1/quizzes/${quiz.id}/versions` : '/api/v1/quizzes', { method: 'POST', headers, body: JSON.stringify(pending.body) });
                const result = await response.json();
                if (!response.ok) {
                    if (response.status < 500 && response.status !== 401) update({ pending: null });
                    setNotice(response.status === 409 ? 'This quiz changed. Your draft is retained. Copy your changes or reload the latest version before saving.' : response.status === 401 ? 'Session expired. Sign in to this account in another tab, then retry the same save.' : result.error?.message ?? 'Save failed. Retry.');
                    return;
                }
                if (quiz) { finish(`/quizzes/${result.data.id}`); return; }
                saved = { id: result.data.id, versionId: result.data.versionId };
                update({ pending: { ...pending, saved } });
                setNotice('Starting Practice…');
            }
            const response = await fetch(`/api/v1/quizzes/${saved.id}/attempts`, { method: 'POST', headers, body: JSON.stringify({ mode: 'practice', expectedVersionId: saved.versionId }) });
            const result = await response.json();
            if (!response.ok) {
                const message = response.status === 401 ? 'Sign in to this account in another tab, then retry starting Practice.' : result.error?.message ?? 'Practice could not start. Retry or open the saved quiz.';
                setNotice(`Quiz saved. ${message}`);
                return;
            }
            finish(`/attempts/${result.data.id}${result.data.status === 'completed' ? '/results' : ''}`);
        } catch { setNotice(saved ? 'Quiz saved. The Practice start outcome is uncertain. Retry the same start.' : 'Save outcome is uncertain. Your request is retained. Retry the same save to resolve it.'); }
        finally { setBusy(false); }
    }
    if (!ready) return <p role="status">Loading private draftâ€¦</p>;
    return <><p role="status">{notice}</p>{!storage && <p role="alert">Refresh recovery is unavailable. Keep this tab open and copy your work before leaving.</p>}
        {!quiz && <Prompt/>}<fieldset disabled={busy || !!draft.pending}><legend>{quiz ? 'Edit saved questions' : 'Import quiz'}</legend>
        {!quiz && <><label>Quiz title<input value={draft.title} placeholder={parsed?.document?.title ?? 'Imported quiz'} onChange={e => update({ title: e.target.value })}/></label><label>Collection<select value={draft.collectionId} onChange={e => update({ collectionId: e.target.value })}><option value="">Choose a collection</option>{collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><Link href="/collections/new" target="_blank">Create a collection in another tab</Link><p>Refresh this page after creating a collection to restore your draft and update the choices.</p></>}
        <details ref={sourceDetails} open={largeSource?undefined:true}><summary hidden={!largeSource}>Original JSON source</summary><label>JSON source<textarea className={styles.json} spellCheck={false} autoCorrect="off" autoCapitalize="off" aria-label="JSON source" rows={12} value={draft.source} onChange={e=>acceptSource(e.target.value)} onPaste={e=>{
            const pasted=e.clipboardData.getData('text/plain');
            if(bytes(pasted)<=256*1024)return;
            // Match textarea replacement/newline semantics without first asking
            // the browser to lay out a multi-megabyte native editing operation.
            e.preventDefault();const field=e.currentTarget;
            const current=field.value;const source=current.slice(0,field.selectionStart)+pasted.replace(/\r\n?/g,'\n')+current.slice(field.selectionEnd);
            if(acceptSource(source) && bytes(source)>256*1024){if(sourceDetails.current)sourceDetails.current.open=false;requestAnimationFrame(()=>sourceDetails.current?.querySelector('summary')?.focus());}
        }}/></label></details>
        {largeSource && <p>Large source retained. Expand Original JSON source to edit it.</p>}
        {validating && <p role="status">Validating import. You can keep editing; your source is retained.</p>}
        {validationUnavailable && <p role="alert">Background validation is unavailable. Your source is retained. Copy it before refreshing or trying another browser.</p>}
        {parsed && <>{parsed.total > 0 && <><p role="status">Fix the JSON source to continue. {parsed.total} issues ({parsed.errors.length} shown).</p><ul>{parsed.errors.map((error, i) => <li key={i}>Line {draft.source.slice(0, error.offset).split('\n').length}, column {error.offset - draft.source.lastIndexOf('\n', error.offset - 1)}: {error.message}</li>)}</ul></>}
            {quiz ? <>
            {!!parsed.repairs.length && <><h2>Review repairs</h2><p>{parsed.repairs.length} comments or trailing commas removed. Original source remains above.</p><ul>{parsed.repairs.slice(0,50).map((r, i) => <li key={i}>{r.kind} at source offset {r.offset}</li>)}</ul>{parsed.repairs.length>50&&<p>Showing the first 50 repairs. The full corrected source is available below.</p>}<details open={bytes(parsed.corrected)>256*1024?undefined:true}><summary hidden={bytes(parsed.corrected)<=256*1024}>Corrected JSON source</summary><label>Corrected source<textarea className={styles.json} spellCheck={false} readOnly rows={10} value={parsed.corrected}/></label></details>{!draft.accepted && <button type="button" onClick={() => update({ accepted: true })}>Accept repairs</button>}</>}
            <button type="button" disabled={!parsed.document} onClick={() => { if (parsed.document) update({ questions: editable(parsed.document.questions) }); }}>Replace questions from JSON</button></> :
                parsed.document && <p role="status">{parsed.repairs.length > 0 ? 'JSON repaired by removing comments or trailing commas. ' : ''}{parsed.document.questions.length === 1 ? '1 question' : `${parsed.document.questions.length} questions`} ready for Practice.</p>}</>}
        </fieldset>
        {quiz && draft.questions && <><QuestionEditor questions={draft.questions} disabled={busy || !!draft.pending} onChange={questions => update({ questions })}/><p>{validation.total} validation issues</p><ul>{validation.issues.map((issue, i) => <li key={i}>{issue.path}: {issue.message}</li>)}</ul></>}
        {(!quiz || draft.questions || draft.pending) && <button type="button" disabled={busy || (!draft.pending && (quiz ? !validation.valid : !parsed?.document || !collections.some(c => c.id === draft.collectionId)))} onClick={save}>{draft.pending?.saved ? 'Retry starting Practice' : draft.pending ? 'Retry same save' : quiz ? 'Save content' : 'Save and start Practice'}</button>}
        {savedQuiz && !busy && <p><button type="button" onClick={() => finish(`/quizzes/${savedQuiz.id}`)}>Open saved quiz</button></p>}
        {dirty && <>{quiz && <details open={largeRecovery?undefined:true}><summary hidden={!largeRecovery}>Show draft for copying</summary><label>Copy draft for recovery<textarea className={styles.json} spellCheck={false} readOnly rows={4} value={recoveryValue} onFocus={e => e.target.select()}/></label></details>}<button type="button" disabled={busy || !!draft.pending} onClick={() => { if (window.confirm('Discard unsaved changes and reload?')) { discardTab(key); setDirty(false); window.location.reload(); } }}>Discard draft and reload latest</button></>}
    </>;
}




