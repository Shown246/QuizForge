import { it, expect, vi } from 'vitest';
import { boundedBody, jsonBody, mutationOrigin, errorResponse } from '../../src/lib/http/security';
import { safeLog } from '../../src/lib/observability/logger';
it('enforces byte limits with and without content-length', async () => { for (const headers of [new Headers(), new Headers({ 'content-length': '20' })])
    await expect(boundedBody(new Request('http://localhost', { method: 'POST', body: '123456', headers }), 5)).rejects.toMatchObject({ status: 413 }); });
it('rejects foreign and missing browser origins', () => { for (const origin of ['https://foreign.test', null])
    expect(() => mutationOrigin(new Request('http://localhost', { headers: origin ? { origin } : undefined }), 'http://localhost')).toThrow(); });
it('maps malformed bodies and hides unknown errors with no-store', async () => { await expect(jsonBody(new Request('http://localhost', { method: 'POST', body: '{', headers: { 'content-type': 'application/json' } }))).rejects.toMatchObject({ status: 400 }); const response = errorResponse(new Error('secret token')); expect(response.status).toBe(503); expect(response.headers.get('cache-control')).toBe('private, no-store'); expect(await response.text()).not.toContain('secret'); });
it('drops private data at logging entry', () => { const spy = vi.spyOn(console, 'info').mockImplementation(() => { }); safeLog({ requestId: 'invalid', action: 'https://secret.test/?token=secret', outcome: 'ok', durationMs: 1 }); expect(spy.mock.calls.flat().join()).not.toContain('secret'); spy.mockRestore(); });
