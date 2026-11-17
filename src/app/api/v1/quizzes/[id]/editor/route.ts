import { quizOperation } from '../../../../../../features/quizzes/server/service';
import { checkedId } from '../../../../../../features/quizzes/server/http';
import { errorResponse, privateJson } from '../../../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    try { return privateJson(await quizOperation({ operation: 'editor', id: checkedId((await params).id) })); } catch (error) { return errorResponse(error); }
}
