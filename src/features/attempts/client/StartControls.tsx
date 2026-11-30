'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Mode } from '../contracts/attempt';
import { draftKey } from '../../identity/client/invalidation';
import { discardTab, loadTab, saveTab } from '../../../lib/storage/tab';
import { uuid } from '../../collections/domain/validation';
type Start = { key: string; mode: Mode; expectedVersionId: string };
function valid(value: unknown): value is Start { const s = value as Start; return !!s && uuid.test(s.key) && ['practice','exam'].includes(s.mode) && uuid.test(s.expectedVersionId) && Object.keys(s).every(k => ['key','mode','expectedVersionId'].includes(k)); }
export function StartControls({ owner, quizId, versionId }: { owner: string; quizId: string; versionId: string }) {
    const router = useRouter(); const storageKey = draftKey(owner, 'attempt', `start:${quizId}`);
    const [pending, setPending] = useState<Start>(); const [busy, setBusy] = useState(false); const [ready, setReady] = useState(false); const [notice, setNotice] = useState('');
    useEffect(() => {
        const loaded = loadTab(storageKey, owner, valid);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPending(loaded.value); setReady(true);
        if (loaded.unavailable) setNotice('Refresh recovery is unavailable. Keep this tab open for retries.');
    }, [owner, storageKey]);
    async function start(mode?: Mode) {
        const action = pending ?? { key: crypto.randomUUID(), mode: mode!, expectedVersionId: versionId };
        setPending(action); setBusy(true);
        if (!saveTab(storageKey, owner, action)) setNotice('Refresh recovery is unavailable. Keep this tab open for retries.');
        try {
            const response = await fetch(`/api/v1/quizzes/${quizId}/attempts`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': action.key, 'X-QuizForge-Account': owner }, body: JSON.stringify({ mode: action.mode, expectedVersionId: action.expectedVersionId }) });
            const body = await response.json();
            if (!response.ok) {
                if (response.status >= 500) { setNotice('Start outcome is uncertain. Retry the same start.'); return; }
                if (response.status !== 401) { discardTab(storageKey); setPending(undefined); }
                setNotice(response.status === 401 ? 'Session expired. Sign in with the same account in another tab, then retry the same start.' : body.error?.message ?? 'Start failed.'); return;
            }
            discardTab(storageKey); setPending(undefined); router.push(`/attempts/${body.data.id}${body.data.status === 'completed' ? '/results' : ''}`); router.refresh();
        } catch { setNotice('Start outcome is uncertain. Retry the same start.'); } finally { setBusy(false); }
    }
    return <section className="panel" aria-label="Start a new attempt"><p>Practice checks lock answers and reveal feedback. Exam keeps feedback hidden until submission. Unfinished attempts expire after 24 hours; there is no exam timer. Unchecked choices can recover in this tab where browser storage permits.</p>{pending ? <button disabled={busy} onClick={() => start()}>Retry same start</button> : <><button className="button-primary" disabled={!ready || busy} onClick={() => start('practice')}>Start Practice</button>{' '}<button disabled={!ready || busy} onClick={() => start('exam')}>Start Exam</button></>}<p role="status">{notice}</p>{notice.includes('newer version') && <button onClick={() => window.location.reload()}>Reload current quiz</button>}{notice.includes('Session expired') && <a href="/sign-in" target="_blank" rel="noopener">Sign in in another tab</a>}</section>;
}
