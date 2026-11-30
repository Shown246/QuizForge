'use client';
import { useEffect, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { AttemptRead, CheckedFeedback, InProgressAttempt, Submission } from '../contracts/attempt';
import { orderedAnswers, playerReducer, reconcile, validRecovery } from '../domain/player';
import { draftKey } from '../../identity/client/invalidation';
import { discardTab, loadTab, saveTab } from '../../../lib/storage/tab';
import { Explanation, Markdown } from '../../../lib/markdown/Markdown';
const noFeedback: CheckedFeedback[] = [];
export function Player({ owner, initial, initialChecked = noFeedback }: { owner: string; initial: InProgressAttempt; initialChecked?: CheckedFeedback[] }) {
    const router = useRouter(); const key = draftKey(owner, 'attempt', initial.id);
    const [state, dispatch] = useReducer(playerReducer, reconcile(initial, initialChecked));
    const [checked, setChecked] = useState(initialChecked); const [ready, setReady] = useState(false); const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(''); const [storageNotice, setStorageNotice] = useState(''); const [confirm, setConfirm] = useState(false); const [unavailable, setUnavailable] = useState(false);
    const [pendingCheck, setPendingCheck] = useState<{ questionId: string; selectedOptionIndex: number }>();
    const finished = useRef(false); const heading = useRef<HTMLHeadingElement>(null);
    const q = initial.questions[state.position]; const lock = checked.find(f => f.questionId === q.id);
    useEffect(() => {
        const loaded = loadTab(key, owner, (v): v is import('../domain/player').Recovery => validRecovery(v, initial));
        if (loaded.value) dispatch({ type: 'reconcile', attempt: initial, checked: initialChecked, local: loaded.value });
        // Restore browser-only storage after the authenticated server render.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (loaded.unavailable) setStorageNotice('Refresh recovery is unavailable. Keep this tab open.');
        if (loaded.discarded) setStorageNotice('Incompatible recovery data was discarded. Server-checked choices are restored.');
        setReady(true);
    }, [initial, initialChecked, key, owner]);
    useEffect(() => {
        if (ready && !finished.current && !unavailable && !saveTab(key, owner, { ...state, attemptId: initial.id, versionId: initial.versionId, updatedAt: new Date().toISOString() })) {
            setStorageNotice('Refresh recovery is unavailable. Keep this tab open.');
        }
    }, [state, ready, key, owner, initial.id, initial.versionId, unavailable]);
    useEffect(() => {
        const warn = (event: BeforeUnloadEvent) => { if (!finished.current) { event.preventDefault(); event.returnValue = ''; } };
        const navigate = (event: MouseEvent) => { const a = (event.target as Element).closest?.('a'); if (!finished.current && a && !a.getAttribute('href')?.startsWith('#') && !event.ctrlKey && !event.metaKey && a.target !== '_blank' && !window.confirm('Leave this unfinished attempt? Unchecked choices are only recoverable in this tab.')) { event.preventDefault(); event.stopPropagation(); } };
        window.addEventListener('beforeunload', warn); document.addEventListener('click', navigate, true);
        const invalidate=()=>{finished.current=true;setUnavailable(true);setChecked([]);setPendingCheck(undefined);};
        window.addEventListener('quizforge:invalidate',invalidate);
        return () => { window.removeEventListener('quizforge:invalidate',invalidate); window.removeEventListener('beforeunload', warn); document.removeEventListener('click', navigate, true); };
    }, []);
    function complete() { finished.current = true; discardTab(key); router.replace(`/attempts/${initial.id}/results`); router.refresh(); }
    async function refreshServer() {
        const response = await fetch(`/api/v1/attempts/${initial.id}`, { cache: 'no-store' }); const body = await response.json();
        if (!response.ok) { handleUnavailable(response.status); throw new Error(response.status === 401 ? 'Session expired. Sign in with the same account in another tab, then reconcile or retry.' : body.error?.message ?? 'Could not reconcile.'); }
        const read = body as AttemptRead;
        if (read.data.status === 'completed') { complete(); return; }
        const feedback = 'checked' in read ? read.checked ?? [] : [];
        setChecked(feedback); dispatch({ type: 'reconcile', attempt: read.data, checked: feedback });
    }
    function handleUnavailable(status: number) { if ([403,404,410].includes(status)) { discardTab(key); setUnavailable(true); finished.current = true; } }
    async function check() {
        const action = pendingCheck ?? { questionId: q.id, selectedOptionIndex: state.choices[q.id]! };
        setPendingCheck(action); setBusy(true); setNotice('');
        try {
            const response = await fetch(`/api/v1/attempts/${initial.id}/check`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-QuizForge-Account': owner }, body: JSON.stringify(action) }); const body = await response.json();
            if (!response.ok) {
                handleUnavailable(response.status);
                if (response.status >= 500) { setNotice('Check outcome is uncertain. Retry the same check or reconcile.'); return; }
                if (response.status !== 401) setPendingCheck(undefined);
                if (['ANSWER_LOCKED','ATTEMPT_ALREADY_COMPLETED'].includes(body.error?.code)) await refreshServer();
                setNotice(response.status === 401 ? 'Session expired. Sign in with the same account in another tab, then retry the same check.' : body.error?.message ?? 'Check failed.'); return;
            }
            const feedback = body.data as CheckedFeedback;
            setChecked(previous => [...previous.filter(f => f.questionId !== feedback.questionId), feedback]);
            dispatch({ type: 'select', questionId: feedback.questionId, choice: feedback.selectedOptionIndex }); setPendingCheck(undefined); setNotice('Answer checked and locked.');
        } catch { setNotice('Check outcome is uncertain. Retry the same check or reconcile.'); } finally { setBusy(false); }
    }
    async function submit(action: Submission) {
        dispatch({ type: 'freeze', submission: action }); setBusy(true); setConfirm(false); setNotice('');
        // Persist the frozen request before beginning an operation with an uncertain outcome.
        if (!saveTab(key, owner, { ...state, pending: action, attemptId: initial.id, versionId: initial.versionId, updatedAt: new Date().toISOString() })) setStorageNotice('Refresh recovery is unavailable. Keep this tab open.');
        try {
            const response = await fetch(`/api/v1/attempts/${initial.id}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-QuizForge-Account': owner }, body: JSON.stringify(action) }); const body = await response.json();
            if (response.ok) { complete(); return; }
            handleUnavailable(response.status);
            if (response.status >= 500) { setNotice('Submission outcome is uncertain. Retry the same submission or reconcile.'); return; }
            if (response.status !== 401) dispatch({ type: 'release' });
            if (['ANSWER_LOCKED','ATTEMPT_ALREADY_COMPLETED'].includes(body.error?.code)) await refreshServer();
            setNotice(response.status === 401 ? 'Session expired. Sign in with the same account in another tab, then retry the same submission.' : body.error?.message ?? 'Submission failed.');
        } catch { setNotice('Submission outcome is uncertain. Retry the same submission or reconcile.'); } finally { setBusy(false); }
    }
    async function reconcileNow() { setBusy(true); try { await refreshServer(); setPendingCheck(undefined); setNotice('Server state reconciled. Checked choices take priority.'); } catch (error) { setNotice((error as Error).message); } finally { setBusy(false); } }
    const answers = orderedAnswers(initial, state); const unanswered = answers.filter(a => a.selectedOptionIndex === null).length;
    function navigate(position: number) { dispatch({ type: 'navigate', position }); setConfirm(false); requestAnimationFrame(() => heading.current?.focus()); }
    if (!ready) return <p>Restoring this tab…</p>;
    if (unavailable) return <><p role="alert">{notice || 'This attempt is unavailable. Its local recovery data was cleared.'}</p><Link href={`/quizzes/${initial.quizId}`}>Back to quiz</Link></>;
    return <div className="study-player"><h1>{initial.title}</h1><p>{initial.mode === 'practice' ? 'Practice' : 'Exam'} · Version {initial.versionNumber}</p><p>Unchecked choices are held in this tab. Unfinished attempts expire after 24 hours; this is not a timed exam.</p><p role="status">{storageNotice}</p>
        <p role="status">{notice}</p>{notice.includes('Session expired') && <a href="/sign-in" target="_blank" rel="noopener">Sign in in another tab</a>}
        <h2 ref={heading} tabIndex={-1}>Question {state.position + 1} of {initial.questions.length}</h2><Markdown source={q.text}/>
        <p>{lock ? 'Checked and locked' : state.choices[q.id] === null ? 'Unanswered' : initial.mode === 'practice' ? 'Selected, unchecked' : 'Selected'}</p>
        <fieldset className="answer-choices" disabled={busy || !!state.pending || !!pendingCheck || !!lock}><legend>Choose one option</legend>{q.options.map((option, i) => <label key={`${q.id}:${i}`}><input type="radio" name={`answer-${q.id}`} aria-label={`Option ${String.fromCharCode(65 + i)}`} aria-describedby={`option-${q.id}-${i}`} checked={state.choices[q.id] === i} onChange={() => dispatch({ type: 'select', questionId: q.id, choice: i })}/><span>{String.fromCharCode(65 + i)}.</span><div className="answer-content" id={`option-${q.id}-${i}`}><Markdown source={option}/></div></label>)}</fieldset>
        <button disabled={busy || !!state.pending || !!pendingCheck || !!lock || state.choices[q.id] === null} onClick={() => dispatch({ type: 'select', questionId: q.id, choice: null })}>Clear answer</button>{' '}
        {initial.mode === 'practice' && !lock && <button className="button-primary" disabled={busy || !!state.pending || state.choices[q.id] === null && !pendingCheck} onClick={check}>{pendingCheck ? 'Retry same check' : 'Check Answer'}</button>}
        {lock && initial.mode === 'practice' && <section className="panel feedback" aria-label="Checked feedback"><h3>{lock.isCorrect ? 'Correct' : 'Incorrect'}</h3><p>Locked option: {String.fromCharCode(65 + lock.selectedOptionIndex)}. Correct option: {String.fromCharCode(65 + lock.correctAnswerIndex)}.</p><Explanation source={lock.explanation}/></section>}
        <nav className="question-nav" aria-label="Question navigation"><button disabled={state.position === 0} onClick={() => navigate(state.position - 1)}>Previous</button><button disabled={state.position === initial.questions.length - 1} onClick={() => navigate(state.position + 1)}>Next</button><label>Jump to question<select value={state.position} onChange={e => navigate(Number(e.target.value))}>{initial.questions.map((item, i) => <option key={item.id} value={i}>{i + 1} — {checked.some(f => f.questionId === item.id) ? 'Checked and locked' : state.choices[item.id] === null ? 'Unanswered' : 'Selected'}</option>)}</select></label></nav>
        <p>{answers.length - unanswered} selected · {unanswered} unanswered</p>
        {state.pending ? <button disabled={busy} onClick={() => submit(state.pending!)}>Retry same submission</button> : <button disabled={busy || !!pendingCheck} onClick={() => unanswered ? setConfirm(true) : submit({ answers, confirmUnanswered: false })}>Submit attempt</button>}{' '}<button disabled={busy} onClick={reconcileNow}>Reconcile server state</button>
        {confirm && <section role="alertdialog" aria-labelledby="unanswered-heading" aria-describedby="unanswered-description" onKeyDown={e => { if (e.key === 'Escape') { setConfirm(false); heading.current?.focus(); } }}><h3 id="unanswered-heading">Submit with {unanswered} unanswered?</h3><p id="unanswered-description">Unanswered questions earn zero points. Submission is final.</p><button autoFocus onClick={() => { setConfirm(false); heading.current?.focus(); }}>Return to questions</button>{' '}<button onClick={() => submit({ answers, confirmUnanswered: true })}>Confirm unanswered and submit</button></section>}
        <p><Link href={`/quizzes/${initial.quizId}`}>Back to quiz</Link></p><button disabled={busy || !!state.pending || !!pendingCheck} onClick={() => { if (window.confirm('Discard unchecked choices in this tab? Checked answers stay locked on the server.')) { discardTab(key); dispatch({ type: 'reconcile', attempt: initial, checked, local: reconcile(initial, checked) }); setNotice('Unchecked choices discarded.'); } }}>Discard unchecked choices</button>
    </div>;
}
