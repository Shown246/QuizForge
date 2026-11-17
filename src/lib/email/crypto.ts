import 'server-only';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export type Envelope = { ciphertext: string; nonce: string; tag: string; keyId: string };
function keys() {
    const active = process.env.OUTBOX_KEY_ID;
    const raw = process.env.OUTBOX_ENCRYPTION_KEY;
    if (!active || !/^[a-zA-Z0-9_-]{1,64}$/.test(active) || !raw || Buffer.from(raw, 'base64').length !== 32) throw new Error('Invalid outbox encryption configuration.');
    const entries: Record<string, string> = { [active]: raw };
    if (process.env.OUTBOX_PREVIOUS_KEYS) Object.assign(entries, JSON.parse(process.env.OUTBOX_PREVIOUS_KEYS));
    return { active, entries };
}
export function encryptPayload(value: unknown, aad: string): Envelope {
    const { active, entries } = keys();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(entries[active], 'base64'), nonce);
    cipher.setAAD(Buffer.from(aad));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return { ciphertext: encrypted.toString('hex'), nonce: nonce.toString('hex'), tag: cipher.getAuthTag().toString('hex'), keyId: active };
}
export function decryptPayload(envelope: Envelope, aad: string): unknown {
    const key = keys().entries[envelope.keyId];
    if (!key || Buffer.from(key, 'base64').length !== 32) throw new Error('Unavailable encryption key.');
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), Buffer.from(envelope.nonce, 'hex'));
    decipher.setAAD(Buffer.from(aad)); decipher.setAuthTag(Buffer.from(envelope.tag, 'hex'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'hex')), decipher.final()]).toString('utf8'));
}
