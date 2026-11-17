import { deletionOperation } from '../../../../../features/operations/server/deletion';
import { attemptId } from '../../../../../features/attempts/server/http';
import { errorResponse, privateJson } from '../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) { try { return privateJson(await deletionOperation({operation:'status',id:attemptId((await context.params).id)})); } catch (error) { return errorResponse(error); } }
