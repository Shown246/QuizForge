'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GuestEditor } from './GuestEditor';
import { GuestPlayer } from './GuestPlayer';
import { clearGuestData, guestTransaction, readGuest } from './storage';
import {
    deleteCollection, deleteQuiz, GUEST_KEY, GUEST_LIFETIME, progress, result,
    saveCollection, saveQuiz, startAttempt, updateAttempt,
    type GuestDraft, type GuestWorkspace as Workspace,
} from '../domain/workspace';

type View = 'dashboard' | 'collections' | 'quizzes' | 'progress' | 'settings' | 'editor' | 'attempt';
export function GuestWorkspace() {
    const [workspace, setWorkspace] = useState<Workspace>(); const session = useRef<string | undefined>(undefined);
    const [view, setView] = useState<View>('dashboard'); const [attemptId, setAttemptId] = useState('');
    const [notice, setNotice] = useState(''); const [loading, setLoading] = useState(true); const [cleared, setCleared] = useState(false);
    const [collectionId, setCollectionId] = useState(''); const [name, setName] = useState(''); const [description, setDescription] = useState('');
    const [filter, setFilter] = useState(''); const [busy, setBusy] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<{ kind: 'quiz' | 'collection' | 'all'; id: string; name: string }>();
    const refresh = useCallback(() => {
        try {
            const next = readGuest();
            if (!next || session.current && next.session !== session.current) { setWorkspace(undefined); setCleared(true); return; }
            setWorkspace(next);
        } catch (error) { setNotice((error as Error).message); setWorkspace(undefined); }
    }, []);
    useEffect(() => {
        let active = true;
        void guestTransaction(undefined, () => {}).then(({ workspace }) => {
            if (active) { session.current = workspace.session; setWorkspace(workspace); }
        }).catch(error => { if (active) setNotice(error.message); }).finally(() => { if (active) setLoading(false); });
        const storage = (event: StorageEvent) => { if (event.key === GUEST_KEY || event.key === null) refresh(); };
        const visibility = () => { if (document.visibilityState === 'visible') refresh(); };
        window.addEventListener('storage', storage); window.addEventListener('quizforge:guest-cleared', refresh);
        document.addEventListener('visibilitychange', visibility);
        // Remove expired content from disk on a timer as well as on reads/writes.
        const timer = setInterval(() => {
            if (session.current) void guestTransaction(session.current, () => {}).then(({ workspace }) => { if (active) setWorkspace(workspace); }).catch(() => { if (active) refresh(); });
        }, 30_000);
        return () => { active = false; clearInterval(timer); window.removeEventListener('storage', storage); window.removeEventListener('quizforge:guest-cleared', refresh); document.removeEventListener('visibilitychange', visibility); };
    }, [refresh]);
    async function change<T>(action: (w: Workspace) => T): Promise<{ value: T } | undefined> {
        if (!session.current || cleared) { setNotice('Continue as guest again to start fresh.'); return; }
        try {
            const response = await guestTransaction(session.current, action);
            setWorkspace(response.workspace); setNotice(''); return { value: response.value };
        } catch (error) { setNotice((error as Error).message); return; }
    }
    async function openEditor(id?: string) {
        if (workspace?.draft && workspace.draft.quizId !== id && !window.confirm('Replace the current unsaved quiz draft? Copy it before continuing if you need to keep it.')) return;
        const response = await change(w => {
            if (w.draft && w.draft.quizId === id) return;
            const q = w.quizzes.find(q => q.id === id);
            if (id && !q) throw new Error('This quiz expired or was deleted.');
            w.draft = { id: crypto.randomUUID(), createdAt: Date.now(), title: q?.title ?? '', collectionId: q?.collectionId ?? w.collections[0]?.id ?? '', source: '', accepted: false,
                ...(q ? { quizId: q.id, baseRevision: q.revision, document: structuredClone(q.document) } : {}) };
        });
        if (response) setView('editor');
    }
    async function persistDraft(draft: GuestDraft) {
        return !!await change(w => {
            if (w.draft?.id !== draft.id) throw new Error('This draft expired or changed in another tab. Copy your work before reopening it.');
            w.draft = draft;
        });
    }
    async function begin(quizId: string, mode: 'practice' | 'exam') {
        setBusy(true);
        const response = await change(w => startAttempt(w, quizId, mode));
        if (response) { setAttemptId(response.value); setView('attempt'); }
        setBusy(false);
    }
    const navigate = (next: View) => { setView(next); setNotice(''); };
    if (loading) return <p role="status">Loading guest workspace…</p>;
    if (!workspace) return <><h1>Guest workspace</h1><p role="alert">{cleared ? 'Guest data was cleared. It cannot be restored or copied into an account.' : notice}</p>
        <button onClick={() => { clearGuestData(); window.location.reload(); }}>Continue as guest with fresh data</button><p><Link href="/sign-in">Sign in</Link></p></>;
    const summary = progress(workspace);
    const attempt = workspace.attempts.find(a => a.id === attemptId);
    const quizzes = workspace.quizzes.filter(q => !filter || q.collectionId === filter);
    const history = workspace.attempts.filter(a => a.completedAt !== undefined).sort((a, b) => b.completedAt! - a.completedAt!);
    const expires = (createdAt: number) => new Date(createdAt + GUEST_LIFETIME).toLocaleString();
    return <>
        <aside className="guest-notice" aria-label="Guest mode"><strong>Guest mode</strong><p>Stored only in this browser. Each item expires seven days after creation; edits and visits do not extend it. Signing in or creating an account deletes all guest work. Clearing browser storage also removes it.</p>
            <Link href="/sign-in">Sign in</Link>{' · '}<Link href="/sign-up">Create account</Link></aside>
        <nav className="guest-nav" aria-label="Guest navigation">{(['dashboard', 'collections', 'quizzes', 'progress', 'settings'] as const).map(item => <button key={item} aria-current={view === item ? 'page' : undefined} onClick={() => navigate(item)}>{item === 'quizzes' ? 'My Quizzes' : item[0].toUpperCase() + item.slice(1)}</button>)}<button className="button-primary" disabled={busy} onClick={() => void openEditor()}>Create Quiz</button></nav>
        <p role="alert">{notice}</p>
        {view === 'dashboard' && <section><h1>Guest dashboard</h1><dl className="metrics">
                <div><dt>Saved quizzes</dt><dd>{workspace.quizzes.length}</dd></div>
                <div><dt>Collections</dt><dd>{workspace.collections.length}</dd></div>
                <div><dt>Completed attempts</dt><dd>{summary.completed}</dd></div>
                <div><dt>Average score</dt><dd>{summary.average === null ? 'No completed attempts' : `${Number(summary.average.toFixed(1))}%`}</dd></div>
            </dl>
            {!workspace.quizzes.length && <p>Create a collection, then import your first quiz to begin studying.</p>}
            {!!workspace.draft && <button onClick={() => setView('editor')}>Resume quiz draft</button>}
            <h2>Unfinished attempts</h2>{!workspace.attempts.some(a => a.completedAt === undefined) && <p className="empty-state">No unfinished attempts.</p>}
            <ul>{workspace.attempts.filter(a => a.completedAt === undefined).map(a => <li key={a.id}><button onClick={() => { setAttemptId(a.id); setView('attempt'); }}>Resume {a.title} ({a.mode})</button> · Expires {expires(a.createdAt)}</li>)}</ul>
            <h2>Recent results</h2>{!history.length && <p className="empty-state">No completed attempts yet.</p>}<ul>{history.slice(0, 5).map(a => <li key={a.id}><button onClick={() => { setAttemptId(a.id); setView('attempt'); }}>Review {a.title} ({a.mode})</button> · {Number(result(a).percentage.toFixed(1))}%</li>)}</ul>
        </section>}
        {view === 'collections' && <section><h1>Guest collections</h1><form onSubmit={async e => {
            e.preventDefault(); setBusy(true);
            const response = await change(w => saveCollection(w, name, description, collectionId || undefined));
            if (response) { setName(''); setDescription(''); setCollectionId(''); }
            setBusy(false);
        }}><h2>{collectionId ? 'Edit collection' : 'Create collection'}</h2><label>Collection name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)}/></label><label>Description<textarea maxLength={2000} value={description} onChange={e => setDescription(e.target.value)}/></label><button disabled={busy}>Save collection</button>{collectionId && <button type="button" onClick={() => { setCollectionId(''); setName(''); setDescription(''); }}>Cancel edit</button>}</form>
            {!workspace.collections.length && <p className="empty-state">No collections yet.</p>}<ul className="catalog" role="list">{workspace.collections.map(c => {
                const children = workspace.quizzes.filter(q => q.collectionId === c.id);
                const attempted = children.filter(q => workspace.attempts.some(a => a.quizId === q.id && a.completedAt !== undefined)).length;
                return <li key={c.id}><h2>{c.name}</h2><p>{c.description}</p><p>{children.length} quizzes · {attempted} of {children.length} attempted · Expires {expires(c.createdAt)}</p><button onClick={() => { setFilter(c.id); setView('quizzes'); }}>View quizzes</button>{' '}<button onClick={() => { setCollectionId(c.id); setName(c.name); setDescription(c.description); }}>Edit {c.name}</button>{' '}<button onClick={() => setDeleteTarget({ kind: 'collection', id: c.id, name: c.name })}>Delete {c.name}</button></li>;
            })}</ul></section>}
        {view === 'quizzes' && <section><h1>Guest quizzes</h1><label>Filter by collection<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">All collections</option>{workspace.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            {!quizzes.length && <p className="empty-state">No quizzes here. Create a collection and import quiz JSON.</p>}
            <ul className="catalog" role="list">{quizzes.map(q => <li key={q.id}><h2>{q.title}</h2><p>{q.document.questions.length} questions · Version {q.versionNumber} · Expires {expires(q.createdAt)}</p><p>{q.document.topic ?? 'No topic'} · {q.document.difficulty ?? 'Unspecified difficulty'}</p>
                <button disabled={busy} onClick={() => void begin(q.id, workspace.preferences.defaultMode)}>Start {workspace.preferences.defaultMode === 'practice' ? 'Practice' : 'Exam'}</button>{' '}
                <button disabled={busy} onClick={() => void begin(q.id, workspace.preferences.defaultMode === 'practice' ? 'exam' : 'practice')}>Start {workspace.preferences.defaultMode === 'practice' ? 'Exam' : 'Practice'}</button>{' '}
                <button onClick={() => void openEditor(q.id)}>Edit {q.title}</button>{' '}<button onClick={() => setDeleteTarget({ kind: 'quiz', id: q.id, name: q.title })}>Delete {q.title}</button>
                <label>Move {q.title} to collection<select value={q.collectionId} onChange={e => {
                    const id = e.target.value;
                    void change(w => { const quiz = w.quizzes.find(item => item.id === q.id); if (!quiz || !w.collections.some(c => c.id === id)) throw new Error('Quiz or collection expired. Reload the library.'); quiz.collectionId = id; quiz.revision++; });
                }}>{workspace.collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                <details><summary>Attempt history for {q.title}</summary><ul>{workspace.attempts.filter(a => a.quizId === q.id).sort((a, b) => b.createdAt - a.createdAt).map(a => <li key={a.id}><button onClick={() => { setAttemptId(a.id); setView('attempt'); }}>{a.completedAt === undefined ? 'Resume' : 'Review'} {a.mode} · Version {a.revision} · {new Date(a.createdAt).toLocaleString()}</button>{a.completedAt !== undefined && ` · ${Number(result(a).percentage.toFixed(1))}%`}</li>)}</ul></details>
            </li>)}</ul>
        </section>}
        {view === 'progress' && <section><h1>Guest progress</h1><p>{summary.completed} completed attempts · Average score: {summary.average === null ? 'No completed attempts' : `${Number(summary.average.toFixed(1))}%`}</p><p>Average score is the arithmetic mean of completed attempt percentages.</p>
            {!history.length ? <p>Complete a Practice or Exam attempt to see progress.</p> : <ul>{history.map(a => <li key={a.id}><button onClick={() => { setAttemptId(a.id); setView('attempt'); }}>Review {a.title} ({a.mode})</button> · Version {a.revision} · {new Date(a.completedAt!).toLocaleString()} · {Number(result(a).percentage.toFixed(1))}%</li>)}</ul>}
        </section>}
        {view === 'settings' && <section><h1>Guest settings</h1><label>Default study mode<select value={workspace.preferences.defaultMode} onChange={e => { const mode = e.target.value as 'practice' | 'exam'; void change(w => { w.preferences.defaultMode = mode; }); }}><option value="practice">Practice</option><option value="exam">Exam</option></select></label><p>Preferences expire {expires(workspace.preferences.createdAt)}.</p><button onClick={() => setDeleteTarget({ kind: 'all', id: '', name: 'all guest data' })}>Clear guest data</button>
            <p>Expired data is removed while the app is open or the next time you visit. A closed browser cannot run cleanup. Guest mode requires the site to load; it does not install an offline app.</p></section>}
        {view === 'editor' && (workspace.draft ? <GuestEditor key={workspace.draft.id} initial={workspace.draft} collections={workspace.collections} persist={persistDraft} save={async draft => {
            const response = await change(w => {
                if (w.draft?.id !== draft.id) throw new Error('This draft expired or was changed in another tab. Copy your work before reopening it.');
                const id = saveQuiz(w, draft);
                return draft.quizId ? undefined : startAttempt(w, id, 'practice');
            });
            if (response) {
                setFilter('');
                if (response.value) { setAttemptId(response.value); setView('attempt'); }
                else setView('quizzes');
            }
            return !!response;
        }} cancel={() => setView('quizzes')}/> : <p>This draft expired or was saved in another tab. <button onClick={() => void openEditor()}>Create Quiz</button></p>)}
        {view === 'attempt' && (attempt ? <GuestPlayer key={attempt.id} attempt={attempt} change={async action => !!await change(w => updateAttempt(w, attempt.id, action))} back={() => setView('quizzes')}/> : <p>This attempt expired or was deleted. <button onClick={() => setView('quizzes')}>Back to library</button></p>)}
        {deleteTarget && <section role="alertdialog" aria-labelledby="guest-delete-heading" aria-describedby="guest-delete-description" onKeyDown={e => { if (e.key === 'Escape') setDeleteTarget(undefined); }}><h2 id="guest-delete-heading">Delete {deleteTarget.name}?</h2><p id="guest-delete-description">This cannot be undone.{deleteTarget.kind === 'quiz' ? ' Quiz attempts and results will also be deleted.' : deleteTarget.kind === 'all' ? ' All quizzes, collections, drafts, answers, results and preferences will be deleted from this browser.' : ' Only empty collections can be deleted.'}</p>
            <button autoFocus onClick={() => setDeleteTarget(undefined)}>Cancel</button><button disabled={busy} onClick={async () => {
                if (deleteTarget.kind === 'all') { clearGuestData(); setWorkspace(undefined); setCleared(true); setDeleteTarget(undefined); return; }
                setBusy(true); const target = deleteTarget;
                const response = await change(w => target.kind === 'quiz' ? deleteQuiz(w, target.id) : deleteCollection(w, target.id));
                if (response) setDeleteTarget(undefined); setBusy(false);
            }}>Confirm delete</button></section>}
    </>;
}
