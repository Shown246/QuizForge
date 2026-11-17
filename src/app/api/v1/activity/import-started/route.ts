import { quizMutation } from '../../../../../features/quizzes/server/http';
export async function POST(request: Request) { return quizMutation(request, 'import-started'); }
