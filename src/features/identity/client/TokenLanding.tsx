'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { invalidateAccount } from './invalidation';
import { clearGuestData } from '../../guest/client/storage';
export function TokenLanding() {
    const token = useRef<{ token_hash: string; type: string } | undefined>(undefined);
    const [message, setMessage] = useState('Select Continue to use this single-use link.');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        const values = new URLSearchParams(window.location.hash.slice(1));
        const token_hash = values.get('token_hash'), type = values.get('type');
        window.history.replaceState(null, '', '/auth/confirm');
        if (token_hash && (type === 'signup' || type === 'recovery')) token.current = { token_hash, type };
    }, []);
    return <><h1>Continue to your account</h1><p role="status">{message}</p><button disabled={busy} onClick={async () => {
        if (!token.current) { setMessage('This link is incomplete or already used. Request a fresh link.'); return; }
        setBusy(true);
        try {
            const response = await fetch('/api/auth/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(token.current) });
            const body = await response.json();
            if (!response.ok) { setMessage(body.error.message); token.current = undefined; return; }
            clearGuestData(); invalidateAccount(); window.location.replace(body.data.redirect);
        } catch { setMessage('Connection unavailable. Please retry Continue.'); } finally { setBusy(false); }
    }}>{busy ? 'Checking link…' : 'Continue'}</button><p><Link href="/verify-email">New verification link</Link> · <Link href="/recover">New recovery link</Link></p></>;
}
