'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useImportValidation } from './useImportValidation';
import { bytes, MAX_BYTES, validateImport, type ImportDocument } from '../domain/contract';
import { editable, external, type EditableQuestion } from '../domain/editor';
import { QuestionEditor } from './QuestionEditor';
import { Prompt } from './Prompt';
import { draftKey } from '../../identity/client/invalidation';
import { discardTab, loadTab, saveTab } from '../../../lib/storage/tab';
import type { Quiz } from '../../quizzes/server/service';
import styles from './Authoring.module.css';
type Pending = { key: string; body: { title?: string; collectionId?: string; document: ImportDocument; expectedRevision?: number; baseVersionId?: string; importSessionId?: string } };
type Draft = { source: string; accepted: boolean; questions: EditableQuestion[] | null; title: string; collectionId: string; pending: Pending | null; importSession: { id: string; last: number } | null; revision: number; versionId: string; metadata?: Pick<ImportDocument, 'topic' | 'difficulty'> };
function validDraft(value: unknown): value is Draft {
    try {
        const d = value as Draft;
        return !!d && typeof d.source === 'string' && bytes(d.source) <= MAX_BYTES && typeof d.accepted === 'boolean' && typeof d.title === 'string' && typeof d.collectionId === 'string' && Number.isSafeInteger(d.revision) && typeof d.versionId === 'string' &&
            (d.importSession === null || (typeof d.importSession.id === 'string' && typeof d.importSession.last === 'number')) &&
            (d.pending === null || (typeof d.pending.key === 'string' && validateImport(d.pending.body.document).valid)) &&
            (d.questions === null || (Array.isArray(d.questions) && d.questions.length <= 100 && d.questions.every(q => typeof q.id === 'string' && typeof q.text === 'string' && typeof q.explanation === 'string' && (q.correctId === null || typeof q.correctId === 'string') && Array.isArray(q.options) && q.options.length <= 6 && q.options.every(o => typeof o.id === 'string' && typeof o.text === 'string'))));
    } catch { return false; }
}
export function Authoring({ owner, collections, initialCollection = '', quiz }: { owner: string; collections: { id: string; name: string }[]; initialCollection?: string; quiz?: Quiz }) {
    const router = useRouter(); const key = draftKey(owner, 'import', quiz?.id ?? 'new');
    const [draft, setDraft] = useState<Draft>({ source: '', accepted: false, questions: quiz?.document ? editable(quiz.document.questions) : null, title: quiz?.title ?? '', collectionId: quiz?.collectionId ?? initialCollection, pending: null, importSession: null, revision: quiz?.revision ?? 1, versionId: quiz?.versionId ?? '' });
    const [ready, setReady] = useState(false); const [storage, setStorage] = useState(true); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [dirty, setDirty] = useState(false);
    const sourceDetails=useRef<HTMLDetailsElement>(null);
    const largeSource=useMemo(()=>bytes(draft.source)>256*1024,[draft.source]);
    useEffect(()=>{if(ready && largeSource && !sourceDetails.current?.open)sourceDetails.current?.querySelector('summary')?.focus();},[ready,largeSource]);
    useEffect(() => {
        const loaded = loadTab(key, owner, validDraft);
        // Hydration deliberately restores only this owner's bounded tab envelope.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (loaded.value) { setDraft(loaded.value); setDirty(true); }
        setStorage(!loaded.unavailable); setReady(true);
    }, [key, owner]);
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
    const {parsed,pending:validating,failed:validationUnavailable}=useImportValidation(draft.source,draft.accepted);
    const canonicalDocument=useMemo<ImportDocument>(()=>({schemaVersion:1,...(!quiz?draft.metadata:{}),questions:external(draft.questions??[])}),[quiz,draft.metadata,draft.questions]);
    const validation=useMemo(()=>validateImport(canonicalDocument),[canonicalDocument]);
    const recoveryValue=useMemo(()=>dirty?JSON.stringify(draft.questions?canonicalDocument:{source:draft.source},null,2):'',[dirty,draft.questions,canonicalDocument,draft.source]);
    const largeRecovery=useMemo(()=>bytes(recoveryValue)>256*1024,[recoveryValue]);
    async function save() {
        const pending = draft.pending ?? { key: crypto.randomUUID(), body: quiz ? { document: canonicalDocument, expectedRevision: draft.revision, baseVersionId: draft.versionId } : { title: draft.title, collectionId: draft.collectionId, document: canonicalDocument, ...(draft.importSession ? { importSessionId: draft.importSession.id } : {}) } };
        update({ pending }); setBusy(true); setNotice('Savingâ€¦');
        try {
            const response = await fetch(quiz ? `/api/v1/quizzes/${quiz.id}/versions` : '/api/v1/quizzes', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending.key, 'X-QuizForge-Account': owner }, body: JSON.stringify(pending.body) });
            const result = await response.json();
            if (!response.ok) {
                if (response.status < 500) update({ pending: null });
                setNotice(response.status === 409 ? 'This quiz changed. Your draft is retained. Copy your changes or reload the latest version before saving.' : response.status === 401 ? 'Session expired. Sign in to this account in another tab, then retry the same save.' : result.error?.message ?? 'Save failed. Retry.'); return;
            }
            discardTab(key); setDirty(false); setDraft(d => ({ ...d, pending: null })); router.push(`/quizzes/${result.data.id}`); router.refresh();
        } catch { setNotice('Save outcome is uncertain. Your request is retained. Retry the same save to resolve it.'); }
        finally { setBusy(false); }
    }
    if (!ready) return <p role="status">Loading private draftâ€¦</p>;
    return <><p role="status">{notice}</p>{!storage && <p role="alert">Refresh recovery is unavailable. Keep this tab open and copy your work before leaving.</p>}
        {!quiz && <Prompt/>}<fieldset disabled={busy || !!draft.pending}><legend>{quiz ? 'Edit saved questions' : 'Import quiz'}</legend>
        {!quiz && <><label>Quiz title<input value={draft.title} onChange={e => update({ title: e.target.value })}/></label><label>Collection<select value={draft.collectionId} onChange={e => update({ collectionId: e.target.value })}><option value="">Choose a collection</option>{collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><Link href="/collections/new" target="_blank">Create a collection in another tab</Link><p>Refresh this page after creating a collection to restore your draft and update the choices.</p></>}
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
        {parsed && <><p>{parsed.total} issues ({parsed.errors.length} shown)</p><ul>{parsed.errors.map((error, i) => <li key={i}>Line {draft.source.slice(0, error.offset).split('\n').length}, column {error.offset - draft.source.lastIndexOf('\n', error.offset - 1)}: {error.message}</li>)}</ul>
            {!!parsed.repairs.length && <><h2>Review repairs</h2><p>{parsed.repairs.length} comments or trailing commas removed. Original source remains above.</p><ul>{parsed.repairs.slice(0,50).map((r, i) => <li key={i}>{r.kind} at source offset {r.offset}</li>)}</ul>{parsed.repairs.length>50&&<p>Showing the first 50 repairs. The full corrected source is available below.</p>}<details open={bytes(parsed.corrected)>256*1024?undefined:true}><summary hidden={bytes(parsed.corrected)<=256*1024}>Corrected JSON source</summary><label>Corrected source<textarea className={styles.json} spellCheck={false} readOnly rows={10} value={parsed.corrected}/></label></details>{!draft.accepted && <button type="button" onClick={() => update({ accepted: true })}>Accept repairs</button>}</>}
            <button type="button" disabled={!parsed.document} onClick={() => { if (parsed.document) update({ questions: editable(parsed.document.questions), title: draft.title || parsed.document.title || '', metadata: { ...(parsed.document.topic ? { topic: parsed.document.topic } : {}), ...(parsed.document.difficulty ? { difficulty: parsed.document.difficulty } : {}) } }); }}>Review and edit questions</button></>}
        </fieldset>
        {draft.questions && <><QuestionEditor questions={draft.questions} disabled={busy || !!draft.pending} onChange={questions => update({ questions })}/><p>{validation.total} validation issues</p><ul>{validation.issues.map((issue, i) => <li key={i}>{issue.path}: {issue.message}</li>)}</ul>
        <button type="button" disabled={busy || (!draft.pending && (!validation.valid || (!quiz && (!draft.title.trim() || !draft.collectionId))))} onClick={save}>{draft.pending ? 'Retry same save' : quiz ? 'Save content' : 'Save quiz'}</button></>}
        {dirty && <><details open={largeRecovery?undefined:true}><summary hidden={!largeRecovery}>Show draft for copying</summary><label>Copy draft for recovery<textarea className={styles.json} spellCheck={false} readOnly rows={4} value={recoveryValue} onFocus={e => e.target.select()}/></label></details><button type="button" disabled={busy || !!draft.pending} onClick={() => { if (window.confirm('Discard unsaved changes and reload?')) { discardTab(key); setDirty(false); window.location.reload(); } }}>Discard draft and reload latest</button></>}
    </>;
}




