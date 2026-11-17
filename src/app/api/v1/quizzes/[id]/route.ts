import { quizOperation } from '../../../../../features/quizzes/server/service';
import { quizMutation, checkedId } from '../../../../../features/quizzes/server/http';
import { errorResponse, privateJson } from '../../../../../lib/http/security';
import { deleteQuiz } from '../../../../../features/operations/server/http';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
    try { return privateJson(await quizOperation({ operation: 'detail', id: checkedId((await context.params).id) })); } catch (error) { return errorResponse(error); }
}
export async function PATCH(request: Request, context: Context) { return quizMutation(request, 'patch', (await context.params).id); }
export async function DELETE(request: Request, context: Context) { return deleteQuiz(request, (await context.params).id); }
