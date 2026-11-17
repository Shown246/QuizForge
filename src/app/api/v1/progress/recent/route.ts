import { progressOperation } from '../../../../../features/progress/server/service';
import { historyParams } from '../../../../../features/attempts/server/http';
import { errorResponse, privateJson } from '../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) { try { return privateJson(await progressOperation({ operation: 'recent', ...historyParams(new URL(request.url).searchParams) })); } catch (error) { return errorResponse(error); } }
