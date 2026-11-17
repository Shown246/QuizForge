import { quizMutation } from '../../../../../../features/quizzes/server/http';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return quizMutation(request, 'version', (await params).id); }
