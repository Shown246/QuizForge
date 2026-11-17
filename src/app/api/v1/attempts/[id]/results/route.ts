import { attemptRead } from '../../../../../../features/attempts/server/http';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) { return attemptRead((await context.params).id, 'results'); }
