'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { invalidateAccount } from '../../identity/client/invalidation';
import { discardTab, loadTab, saveTab } from '../../../lib/storage/tab';
import { validDeletionPending, type PendingDeletion } from '../contracts/deletion';
export function DeleteControls({ owner, quiz }: { owner: string; quiz?: { id: string; revision: number } }) {
    const router = useRouter(); const modal = useRef<HTMLDialogElement>(null); const trigger = useRef<HTMLButtonElement>(null); const heading = useId();
    const kind = quiz ? 'quiz' : 'account'; const storage = `quizforge:${owner}:delete:${kind}:${quiz?.id ?? owner}`;
    const [pending,setPending] = useState<PendingDeletion | null>(null); const [ready,setReady] = useState(false); const [busy,setBusy] = useState(false); const [notice,setNotice] = useState(''); const [confirmed,setConfirmed] = useState(false);
    useEffect(() => {
        const saved = loadTab(storage,owner,validDeletionPending);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (saved.value) setPending(saved.value);
        if (saved.unavailable) setNotice('Retry recovery is unavailable. Keep this tab open if the outcome is uncertain.');
        setReady(true);
    },[storage,owner]);
    async function remove() {
        const action = pending ?? {key:crypto.randomUUID(),revision:quiz?.revision ?? null}; setPending(action); setBusy(true);
        if (!saveTab(storage,owner,action)) setNotice('Retry recovery is unavailable. Keep this tab open.');
        try {
            const response = await fetch(quiz ? `/api/v1/quizzes/${quiz.id}` : '/api/v1/account/deletion',{method:quiz?'DELETE':'POST',headers:{'Content-Type':'application/json','Idempotency-Key':action.key,'X-QuizForge-Account':owner},body:JSON.stringify({confirm:true,...(quiz?{expectedRevision:action.revision}:{})})});
            const result = await response.json();
            if (!response.ok) {
                if ([400,409,422].includes(response.status)) { discardTab(storage); setPending(null); }
                setNotice(result.error?.code==='REAUTHENTICATION_REQUIRED' ? 'Confirm your password below, then retry the same deletion.' : response.status===401 ? 'Your session is unavailable. Sign in again to check access; a committed deletion keeps the account unavailable.' : result.error?.message ?? 'Deletion could not be confirmed. Retry the same request.'); return;
            }
            discardTab(storage);
            if (quiz) { router.replace(`/deletions/${result.data.id}`); router.refresh(); }
            else { invalidateAccount(); window.location.replace('/account-deletion-requested'); }
        } catch { setNotice('Deletion outcome is uncertain. Retry the same request.'); }
        finally { setBusy(false); }
    }
    return <section><button ref={trigger} disabled={!ready || busy} onClick={() => { setConfirmed(false); modal.current?.showModal(); }}>{pending?'Retry same deletion':`Delete ${kind}`}</button>
        <p role="status">{notice}</p><dialog ref={modal} aria-labelledby={heading} onClose={() => trigger.current?.focus()} onCancel={event => { if (busy) event.preventDefault(); }}>
            <h2 id={heading}>Permanently delete {kind}?</h2><p>{quiz?'This removes this quiz, all its versions, and all associated attempts and results.':'This removes your account, collections, quizzes, attempts and results, and signs you out.'} There is no undo.</p>
            <p>Access stops as soon as the request commits. Purge runs in the background, with a target of 24 hours. Earlier encrypted backups expire within seven days. Minimal deletion tombstones remain for 14 days; provider logs follow provider retention.</p>
            <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy}/>I understand this deletion is permanent</label>
            <p role="status">{notice}</p><button disabled={!confirmed || busy} onClick={remove}>{busy?'Requesting deletionâ€¦':'Confirm permanent deletion'}</button>{' '}<button disabled={busy} onClick={() => modal.current?.close()}>Cancel</button>
        </dialog></section>;
}
