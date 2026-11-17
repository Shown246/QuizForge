import { beforeEach, expect, it, vi } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { Webhook } from 'standardwebhooks';
vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../src/features/operations/server/client', () => ({ operationalClient: () => ({ rpc: mocks.rpc }) }));
import { enqueueHook } from '../../src/features/email/server/hook';
import { isEmailTokenHash } from '../../src/lib/auth/tokens';
import { decryptPayload } from '../../src/lib/email/crypto';
beforeEach(() => {
    mocks.rpc.mockReset(); process.env.APP_ORIGIN = 'http://localhost:3000'; process.env.OUTBOX_KEY_ID = 'test'; process.env.OUTBOX_ENCRYPTION_KEY = randomBytes(32).toString('base64'); process.env.AUTH_EMAIL_HOOK_SECRET = 'v1,whsec_' + randomBytes(32).toString('base64');
});
function event(action = 'signup', tokenHash = 'a'.repeat(64)) {
    const raw = Buffer.from(JSON.stringify({ user: { id: randomUUID(), email: 'synthetic@example.invalid' }, email_data: { email_action_type: action, token_hash: tokenHash } }));
    const date = new Date(), id = randomUUID();
    const headers = new Headers({ 'webhook-id': id, 'webhook-timestamp': Math.floor(date.getTime()/1000).toString(), 'webhook-signature': new Webhook(process.env.AUTH_EMAIL_HOOK_SECRET!.replace('v1,whsec_', '')).sign(id, date, raw) });
    return { raw, headers };
}
it('rejects authentic unsupported actions and modified raw bytes before enqueue', async () => {
    const unsupported = event('magiclink'); await expect(enqueueHook(unsupported.raw, unsupported.headers)).rejects.toMatchObject({ status: 422 });
    const valid = event(); await expect(enqueueHook(Buffer.concat([valid.raw, Buffer.from(' ')]), valid.headers)).rejects.toMatchObject({ status: 403 });
    expect(mocks.rpc).not.toHaveBeenCalled();
});
it('accepts complete SSR PKCE token hashes and preserves their flow prefix', async () => {
    const tokenHash = 'pkce_' + 'a'.repeat(64);
    expect(isEmailTokenHash(tokenHash)).toBe(true);
    for (const invalid of ['pkce_', 'other_' + 'a'.repeat(64), tokenHash + '\n', '<script>', null]) expect(isEmailTokenHash(invalid)).toBe(false);
    mocks.rpc.mockResolvedValue({ error: null, data: { id: randomUUID() } });
    const valid = event('signup', tokenHash); await enqueueHook(valid.raw, valid.headers);
    const input = mocks.rpc.mock.calls[0][1].input;
    const payload = decryptPayload(input, `${input.eventId}:${input.digest}`) as { tokenHash: string; text: string };
    expect(payload.tokenHash).toBe(tokenHash); expect(payload.text).toContain(`token_hash=${tokenHash}`);
});
it('waits for durable enqueue and exposes failures without returning success', async () => {
    let commit!: (value: unknown) => void;
    mocks.rpc.mockReturnValue(new Promise(resolve => { commit = resolve; }));
    const valid = event(); let finished = false; const pending = enqueueHook(valid.raw, valid.headers).then(() => { finished = true; });
    await Promise.resolve(); expect(finished).toBe(false); commit({ error: null, data: { id: randomUUID() } }); await pending; expect(finished).toBe(true);
    mocks.rpc.mockResolvedValue({ error: { code: 'connection_failure' }, data: null });
    await expect(enqueueHook(valid.raw, valid.headers)).rejects.toMatchObject({ status: 503 });
    mocks.rpc.mockResolvedValue({ error: null, data: { error: 'BACKLOG_FULL' } });
    await expect(enqueueHook(valid.raw, valid.headers)).rejects.toMatchObject({ status: 503 });
});
