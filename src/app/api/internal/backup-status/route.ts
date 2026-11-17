import { operationalClient } from '../../../../features/operations/server/client';
import { machineAuthentication } from '../../../../features/operations/server/machine';
import { errorResponse, HttpError, jsonBody, privateJson } from '../../../../lib/http/security';
import type { Json } from '../../../../lib/db/database.types';
export const runtime = 'nodejs';
export async function POST(request: Request) {
    try {
        machineAuthentication(request, process.env.BACKUP_WORKER_SECRET);
        const input = await jsonBody(request, 2048) as Record<string, Json>;
        if (!input || Array.isArray(input) || !['backup-success','backup-failure'].includes(String(input.operation)) || Object.keys(input).some(k => !['operation','snapshotAt','receiptDigest'].includes(k))) throw new HttpError('INVALID_CONTENT', 422, 'Invalid backup receipt.');
        const result = await operationalClient(3000).rpc('quizforge_operations', { input });
        if (result.error) throw new HttpError('INVALID_CONTENT', 422, 'Backup receipt rejected.');
        return privateJson({ data: { recorded: true } });
    } catch (error) { return errorResponse(error); }
}
