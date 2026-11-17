import { currentAccount } from '../../../../features/identity/server/account';
import { privateJson, errorResponse } from '../../../../lib/http/security';
export const dynamic = 'force-dynamic';
export async function GET() { const requestId = crypto.randomUUID(); try {
    return privateJson({ data: await currentAccount() }, 200, requestId);
}
catch (error) {
    return errorResponse(error, requestId);
} }
