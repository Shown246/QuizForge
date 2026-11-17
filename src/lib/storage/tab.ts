let writesAllowed=true;
let activeOwner:string | undefined;
export function blockTabWrites() { writesAllowed=false; }
export function allowTabWrites(owner?:string) { activeOwner=owner;writesAllowed=true; }
export function loadTab<T>(key: string, owner: string, valid: (value: unknown) => value is T): { value?: T; unavailable?: boolean; discarded?: boolean } {
    try {
        const raw = sessionStorage.getItem(key); if (!raw) return {};
        if (raw.length > 8 * 1024 * 1024) { sessionStorage.removeItem(key); return { discarded: true }; }
        let envelope;
        try { envelope = JSON.parse(raw); } catch { sessionStorage.removeItem(key); return { discarded: true }; }
        if (!envelope || envelope.storageVersion !== 1 || envelope.owner !== owner || !valid(envelope.value)) { sessionStorage.removeItem(key); return { discarded: true }; }
        return { value: envelope.value };
    } catch { return { unavailable: true }; }
}
export function saveTab(key: string, owner: string, value: unknown) {
    if (!writesAllowed || activeOwner!==undefined && activeOwner!==owner) return false;
    try { const raw = JSON.stringify({ storageVersion: 1, owner, value }); if (raw.length > 8 * 1024 * 1024) return false; sessionStorage.setItem(key, raw); return true; } catch { return false; }
}
export function discardTab(key: string) { try { sessionStorage.removeItem(key); } catch { /* In-memory work still works. */ } }
