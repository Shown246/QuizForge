import { progressOperation } from '../../../../../features/progress/server/service';
import { errorResponse, privateJson } from '../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function GET() { try { return privateJson(await progressOperation({ operation: 'summary' })); } catch (error) { return errorResponse(error); } }
