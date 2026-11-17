'use client';
import { useState } from 'react';
import { LocalTime } from '../../../components/LocalTime';
import type { DeletionJob } from '../contracts/deletion';
export function DeletionStatus({ initial }: { initial: DeletionJob }) {
    const [job,setJob] = useState(initial); const [busy,setBusy] = useState(false); const [error,setError] = useState('');
    return <section aria-label="Deletion status"><p role="status">{job.state==='complete'?'Deletion complete. Live quiz data has been removed.':job.state==='failed'?'Deletion pending. A step failed and will retry automatically. The quiz remains unavailable.':'Deletion pending. The quiz and its results are unavailable while the purge runs.'}</p><p>Requested <LocalTime value={job.createdAt}/>. Last updated <LocalTime value={job.updatedAt}/>.</p>{job.state==='failed' && <p>Next retry: <LocalTime value={job.nextAttemptAt}/>. Persistent failures need operator attention.</p>}<button disabled={busy} onClick={async () => {
        setBusy(true); setError(''); try { const response=await fetch(`/api/v1/deletions/${job.id}`,{cache:'no-store'}); const value=await response.json(); if (!response.ok) { setError(value.error?.message ?? 'Status unavailable.'); return; } setJob(value.data); } catch {setError('Status could not be refreshed. Please retry.');} finally {setBusy(false);}
    }}>Refresh deletion status</button><p role="status">{error}</p></section>;
}
