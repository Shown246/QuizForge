ï»¿'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Quiz } from '../server/service';
import { draftKey } from '../../identity/client/invalidation';
import { discardTab, loadTab, saveTab } from '../../../lib/storage/tab';
type Fields = { title: string; collectionId: string; topic: string; difficulty: string; revision: number };
type State = Fields & { pending: { key: string; body: object } | null };
function valid(value: unknown): value is State { const d = value as State; return !!d && typeof d.title === 'string' && typeof d.collectionId === 'string' && typeof d.topic === 'string' && typeof d.difficulty === 'string' && Number.isSafeInteger(d.revision) && (d.pending === null || (!!d.pending && typeof d.pending.key === 'string' && typeof d.pending.body === 'object')); }
export function Metadata({ quiz, owner, collections }: { quiz: Quiz; owner: string; collections: { id: string; name: string }[] }) {
    const router = useRouter(); const key = draftKey(owner, 'import', `${quiz.id}:metadata`);
    const [state, setState] = useState<State>({ title: quiz.title, collectionId: quiz.collectionId, topic: quiz.topic ?? '', difficulty: quiz.difficulty ?? '', revision: quiz.revision, pending: null });
    const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [ready, setReady] = useState(false); const [dirty, setDirty] = useState(false);
    useEffect(() => {
        const loaded = loadTab(key, owner, valid);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (loaded.value) { setState(loaded.value); setDirty(true); }
        if (loaded.unavailable) setNotice('Refresh recovery is unavailable. Copy your edits before leaving.');
        setReady(true);
    }, [key, owner]);
    useEffect(() => {
        if (ready && dirty && !saveTab(key, owner, state)) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setNotice('Refresh recovery is unavailable. Keep this tab open and copy edits before leaving.');
        }
    }, [state, ready, dirty, key, owner]);
    useEffect(() => {
        const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
        const navigate = (e: MouseEvent) => { const a = (e.target as Element).closest?.('a'); if (dirty && a && a.target !== '_blank' && !window.confirm('Leave with unsaved metadata?')) { e.preventDefault(); e.stopPropagation(); } };
        window.addEventListener('beforeunload', warn); document.addEventListener('click', navigate, true);
        const invalidate=()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',navigate,true);};
        window.addEventListener('quizforge:invalidate',invalidate);
        return () => {window.removeEventListener('quizforge:invalidate',invalidate);window.removeEventListener('beforeunload', warn); document.removeEventListener('click', navigate, true); };
    }, [dirty]);
    function update(value: Partial<State>) { setDirty(true); setState(s => ({ ...s, ...value })); }
    if (!ready) return <p>Loading metadata draftâ€¦</p>;
    return <form onSubmit={async e => {
        e.preventDefault(); const action = state.pending ?? { key: crypto.randomUUID(), body: { title: state.title, collectionId: state.collectionId, topic: state.topic || null, difficulty: state.difficulty || null, expectedRevision: state.revision } }; update({ pending: action }); setBusy(true);
        try {
            const response = await fetch(`/api/v1/quizzes/${quiz.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': action.key, 'X-QuizForge-Account': owner }, body: JSON.stringify(action.body) }); const result = await response.json();
            if (!response.ok) { if (response.status < 500) update({ pending: null }); setNotice(response.status === 409 ? 'This quiz changed. Your edits remain here. Copy them before reloading the latest page.' : result.error?.message ?? 'Save failed.'); return; }
            discardTab(key); setDirty(false); setState(s => ({ ...s, pending: null, revision: result.data.revision })); setNotice('Metadata saved. Content version unchanged.'); router.refresh();
        } catch { setNotice('Outcome uncertain. Retry the same metadata save.'); } finally { setBusy(false); }
    }}><fieldset disabled={busy || !!state.pending}><legend>Quiz metadata</legend><label>Title<input required value={state.title} onChange={e => update({ title: e.target.value })}/></label><label>Collection<select value={state.collectionId} onChange={e => update({ collectionId: e.target.value })}>{collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Topic<input value={state.topic} onChange={e => update({ topic: e.target.value })}/></label><label>Difficulty<select value={state.difficulty} onChange={e => update({ difficulty: e.target.value })}><option value="">Unspecified</option>{['easy','medium','hard','mixed'].map(d => <option key={d}>{d}</option>)}</select></label></fieldset><button disabled={busy}>{state.pending ? 'Retry metadata save' : 'Save metadata'}</button><p role="status">{notice}</p>{dirty && <><label>Copy metadata changes<textarea readOnly value={JSON.stringify(state, null, 2)} onFocus={e => e.target.select()}/></label><button type="button" disabled={busy || !!state.pending} onClick={() => { if (window.confirm('Discard metadata changes and reload latest?')) { discardTab(key); setDirty(false); window.location.reload(); } }}>Discard metadata and reload</button></>}</form>;
}

