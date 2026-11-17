import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { HttpError } from '../../../lib/http/security';
export function machineAuthentication(request: Request, secret: string | undefined) {
    const actual = Buffer.from(request.headers.get('authorization') ?? '');
    const expected = Buffer.from(`Bearer ${secret ?? ''}`);
    if (!secret || secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new HttpError('UNAUTHENTICATED', 401, 'Worker authentication required.');
}
