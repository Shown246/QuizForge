'use client';
import { blockTabWrites } from '../../../lib/storage/tab';
const channelName = 'quizforge-account';
const storagePrefix = 'quizforge:';
let tabId: string | undefined;
function sender() { return tabId ??= crypto.randomUUID(); }
export function clearPrivateState() {
    blockTabWrites();
    try {
        for (const key of Object.keys(sessionStorage)) if (key.startsWith(storagePrefix)) sessionStorage.removeItem(key);
    } catch { /* Unavailable storage must not prevent sign-out. */ }
    window.dispatchEvent(new Event('quizforge:invalidate'));
}
export function invalidateAccount() {
    clearPrivateState();
    try { const channel = new BroadcastChannel(channelName); channel.postMessage({type:'invalidate',sender:sender()}); channel.close(); } catch { /* Storage event fallback below. */ }
    try { localStorage.setItem('quizforge-invalidation', crypto.randomUUID()); } catch { /* Best effort across reachable tabs. */ }
}
export function watchInvalidation() {
    const invalidate = () => { clearPrivateState(); window.location.replace('/sign-in'); };
    let channel: BroadcastChannel | undefined;
    try { const ownSender=sender(); channel = new BroadcastChannel(channelName); channel.onmessage = event => {if (event.data?.sender!==ownSender) invalidate();}; } catch { /* Fallback below. */ }
    const storage = (event: StorageEvent) => { if (event.key === 'quizforge-invalidation') invalidate(); };
    window.addEventListener('storage', storage);
    return () => { channel?.close(); window.removeEventListener('storage', storage); };
}
// Future drafts must use this owner-scoped namespace; never persist credentials.
export function draftKey(owner: string, kind: 'import' | 'attempt', id: string) { return `${storagePrefix}${owner}:${kind}:${id}`; }
