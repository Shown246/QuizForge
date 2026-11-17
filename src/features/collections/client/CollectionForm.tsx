'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Collection } from '../server/service';
export function CollectionForm({ collection, owner }: { collection?: Collection; owner: string }) {
    const router = useRouter();
    const retry = useRef<{ payload: string; key: string } | undefined>(undefined);
    const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
    return <form onSubmit={async event => {
        event.preventDefault(); setBusy(true); setMessage('');
        const values = Object.fromEntries(new FormData(event.currentTarget));
        const payload = JSON.stringify({ name: values.name, description: values.description, ...(collection ? { expectedRevision: collection.revision } : {}) });
        if (retry.current?.payload !== payload) retry.current = { payload, key: crypto.randomUUID() };
        try {
            const response = await fetch(`/api/v1/collections${collection ? `/${collection.id}` : ''}`, { method: collection ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': retry.current.key, 'X-QuizForge-Account': owner }, body: payload });
            const body = await response.json();
            if (!response.ok) { setMessage(response.status === 409 ? 'This collection changed. Copy your changes, then reload to edit the latest version.' : response.status === 401 ? 'Your session expired. Sign in with the same account in another tab, then retry here.' : body.error.message); return; }
            retry.current = undefined; router.push(`/collections/${body.data.id}`); router.refresh(); setMessage('Collection saved.');
        } catch { setMessage('Connection unavailable. Your changes remain here. Retry to resolve the same save.'); } finally { setBusy(false); }
    }}>
        <label>Name<input name="name" required defaultValue={collection?.name} aria-describedby="collection-limits" /></label>
        <label>Description<textarea name="description" rows={4} defaultValue={collection?.description ?? ''} /></label>
        <p id="collection-limits">Name: up to 120 characters. Description: up to 2,000 characters.</p>
        <p role="status">{message}</p><button disabled={busy}>{busy ? 'Savingâ€¦' : collection ? 'Save changes' : 'Create collection'}</button>
    </form>;
}
export function DeleteCollection({ collection, owner }: { collection: Collection; owner: string }) {
    const router = useRouter();
    const [confirmed, setConfirmed] = useState(false); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
    const key = useRef<string | undefined>(undefined);
    return <section><h2>Delete collection</h2><p>Only empty collections can be deleted. This cannot be undone.</p><label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />I confirm deleting this empty collection.</label><button disabled={!confirmed || busy} onClick={async () => {
        setBusy(true); key.current ??= crypto.randomUUID();
        try {
            const response = await fetch(`/api/v1/collections/${collection.id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current, 'X-QuizForge-Account': owner }, body: JSON.stringify({ expectedRevision: collection.revision }) });
            if (response.status === 204) { router.replace('/collections'); router.refresh(); return; }
            const body = await response.json(); setMessage(body.error.message);
        } catch { setMessage('Connection unavailable. Retry the same deletion to confirm its outcome.'); } finally { setBusy(false); }
    }}>Delete collection</button><p role="status">{message}</p></section>;
}
