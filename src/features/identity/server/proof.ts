import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

type Proof = { user: string; session: string; purpose: 'recovery' | 'deletion'; expires: number; nonce: string };
function secret() {
    const value = process.env.SESSION_PROOF_SECRET;
    if (!value || Buffer.from(value, 'base64').length !== 32) throw new Error('Invalid SESSION_PROOF_SECRET.');
    return Buffer.from(value, 'base64');
}
export function issueProof(user: string, session: string, purpose: Proof['purpose'], now = Date.now()) {
    const payload = Buffer.from(JSON.stringify({ user, session, purpose, expires: now + 300_000, nonce: randomUUID() })).toString('base64url');
    return `${payload}.${createHmac('sha256', secret()).update(payload).digest('base64url')}`;
}
export function verifyProof(token: string | undefined, user: string, session: string, purpose: Proof['purpose'], now = Date.now()) {
    if (!token || token.length > 2048) return false;
    try {
        const [payload, signature, extra] = token.split('.');
        if (extra || !signature) return false;
        const expected = createHmac('sha256', secret()).update(payload).digest();
        const actual = Buffer.from(signature, 'base64url');
        if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;
        const proof: Proof = JSON.parse(Buffer.from(payload, 'base64url').toString());
        return proof.user === user && proof.session === session && proof.purpose === purpose && proof.expires > now && proof.expires <= now + 300_000;
    } catch { return false; }
}
