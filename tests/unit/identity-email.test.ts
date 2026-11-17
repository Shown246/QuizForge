import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { issueProof, verifyProof } from '../../src/features/identity/server/proof';
import { encryptPayload, decryptPayload } from '../../src/lib/email/crypto';
import { accountMessage } from '../../src/lib/email/template';
import { collectionInput, decodeCursor } from '../../src/features/collections/domain/validation';
import { randomBytes, randomUUID } from 'node:crypto';
beforeEach(() => { process.env.SESSION_PROOF_SECRET = randomBytes(32).toString('base64'); process.env.OUTBOX_ENCRYPTION_KEY = randomBytes(32).toString('base64'); process.env.OUTBOX_KEY_ID = 'test-v1'; });
describe('reauthentication proofs', () => {
    it('binds account, session, purpose, signature and five minute lifetime', () => {
        const token = issueProof('owner', 'session', 'deletion', 1000);
        expect(verifyProof(token, 'owner', 'session', 'deletion', 1001)).toBe(true);
        for (const [user, session, purpose] of [['other', 'session', 'deletion'], ['owner', 'other', 'deletion'], ['owner', 'session', 'recovery']] as const) expect(verifyProof(token, user, session, purpose, 1001)).toBe(false);
        expect(verifyProof(token, 'owner', 'session', 'deletion', 301000)).toBe(false);
        expect(verifyProof(token.slice(0, -3), 'owner', 'session', 'deletion', 1001)).toBe(false);
        expect(verifyProof(undefined, 'owner', 'session', 'deletion')).toBe(false);
        expect(verifyProof('true', 'owner', 'session', 'deletion')).toBe(false);
    });
});
describe('encrypted account emails', () => {
    it('authenticates ciphertext, metadata and key rotation', () => {
        const value = { recipient: 'private@example.invalid', token: 'secret-token' }; const envelope = encryptPayload(value, 'event:digest');
        expect(JSON.stringify(envelope)).not.toContain(value.recipient);
        expect(decryptPayload(envelope, 'event:digest')).toEqual(value);
        expect(() => decryptPayload(envelope, 'different:digest')).toThrow();
        expect(() => decryptPayload({ ...envelope, tag: '00'.repeat(16) }, 'event:digest')).toThrow();
        process.env.OUTBOX_PREVIOUS_KEYS = JSON.stringify({ 'test-v1': process.env.OUTBOX_ENCRYPTION_KEY });
        process.env.OUTBOX_KEY_ID = 'test-v2'; process.env.OUTBOX_ENCRYPTION_KEY = randomBytes(32).toString('base64');
        expect(decryptPayload(envelope, 'event:digest')).toEqual(value);
        delete process.env.OUTBOX_PREVIOUS_KEYS;
    });
    it('uses only configured callback and puts tokens in fragments, with escaped HTML', () => {
        const message = accountMessage('http://localhost:3000', 'private@example.invalid', 'a'.repeat(64), 'recovery');
        expect(message.html).toContain('/auth/confirm#token_hash='); expect(message.html).toContain('&amp;type=recovery');
        expect(message.text).not.toContain('?token_hash'); expect(message.subject).toBe('Reset your QuizForge password');
    });
});
describe('collection envelopes', () => {
    it('validates Unicode code points, revisions, keys and rejects unknown fields', () => {
        expect(collectionInput({ name: 'ðŸ§ '.repeat(120) }, randomUUID(), 'create').name).toHaveLength(240);
        for (const value of [{ name: ' ' }, { name: 'a'.repeat(121) }, { name: 'x', owner: randomUUID() }, { name: 'x', description: 'a'.repeat(2001) }]) expect(() => collectionInput(value, randomUUID(), 'create')).toThrow();
        expect(() => collectionInput({ name: 'x', expectedRevision: 1.5 }, randomUUID(), 'patch')).toThrow();
        expect(() => collectionInput({ expectedRevision: 1 }, 'forged', 'delete')).toThrow();
        expect(() => decodeCursor('broken')).toThrow();
    });
});
