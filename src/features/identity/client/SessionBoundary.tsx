'use client';
import { useEffect, useState } from 'react';
import { clearPrivateState, watchInvalidation } from './invalidation';
import { allowTabWrites } from '../../../lib/storage/tab';
import { clearGuestData } from '../../guest/client/storage';
export function SessionBoundary({ owner }: { owner: string }) {
    const [expired, setExpired] = useState(false);
    useEffect(() => {
        clearGuestData();
        try {
            if (sessionStorage.getItem('quizforge:owner') !== owner) clearPrivateState();
            sessionStorage.setItem('quizforge:owner', owner);
        } catch { /* In-memory operation remains available. */ }
        allowTabWrites(owner);
        const stop = watchInvalidation();
        let active=true; const invalidated=()=>{active=false;};
        window.addEventListener('quizforge:invalidate',invalidated);
        const refresh = () => { if (active && document.visibilityState === 'visible') fetch('/api/v1/me', { cache: 'no-store' }).then(async response => { const body = await response.json(); if (!active) return; if (response.status === 401) { setExpired(true); return; } if (!response.ok || body.data.id !== owner) { clearPrivateState(); window.location.replace('/sign-in'); } else setExpired(false); }).catch(() => {}); };
        document.addEventListener('visibilitychange', refresh);
        return () => { active=false; stop(); window.removeEventListener('quizforge:invalidate',invalidated); document.removeEventListener('visibilitychange', refresh); };
    }, [owner]);
    return expired ? <p role="alert">Your session expired. Sign in with the same account in another tab, then return here and retry. Your draft remains in this tab.</p> : null;
}
