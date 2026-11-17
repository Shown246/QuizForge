import { attemptMutation } from '../../../../../../features/attempts/server/http';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { return attemptMutation(request, (await context.params).id, 'submit'); }
