import { decodeWorkspace, GUEST_KEY, newWorkspace, pruneWorkspace, type GuestWorkspace } from '../domain/workspace';

const LOCK = 'quizforge-guest-storage';
export function readGuest() {
    const raw = localStorage.getItem(GUEST_KEY);
    return raw ? pruneWorkspace(decodeWorkspace(raw)) : undefined;
}
export function writeGuest(workspace: GuestWorkspace) {
    const raw = JSON.stringify(workspace);
    if (raw.length > 8 * 1024 * 1024) throw new Error('Guest storage is full. Delete unused quizzes or copy your work before clearing data.');
    try { localStorage.setItem(GUEST_KEY, raw); }
    catch { throw new Error('Browser storage is unavailable or full. Your change was not saved. Copy your work before leaving.'); }
}
// Serialize read-modify-write across tabs. Fail visibly on unsupported browsers,
// rather than silently overwriting another tab's checked answers or deletion.
export async function guestTransaction<T>(session: string | undefined, change: (w: GuestWorkspace) => T) {
    if (!navigator.locks) throw new Error('Guest mode requires a browser with Web Locks support. Try an updated browser.');
    return navigator.locks.request(LOCK, () => {
        const current = readGuest();
        if (session && current?.session !== session) throw new Error('Guest data was cleared in another tab. Continue as guest again to start fresh.');
        const w = current ?? newWorkspace();
        const value = change(w); writeGuest(w); return { workspace: w, value };
    });
}
/** Synchronous removal also fences already-open tabs: transactions require the old session to still exist. */
export function clearGuestData() {
    try { localStorage.removeItem(GUEST_KEY); } catch { /* Auth must still be allowed when storage is disabled. */ }
    window.dispatchEvent(new Event('quizforge:guest-cleared'));
}
