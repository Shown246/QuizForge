import { progressOperation } from '../../../../../../features/progress/server/service';
import { attemptId } from '../../../../../../features/attempts/server/http';
import { errorResponse, privateJson } from '../../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) { try { return privateJson(await progressOperation({ operation: 'coverage', collectionId: attemptId((await context.params).id) })); } catch (error) { return errorResponse(error); } }
