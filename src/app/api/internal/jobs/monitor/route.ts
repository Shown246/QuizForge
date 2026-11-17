import { operationalStatus } from '../../../../../features/operations/server/status';
import { machineAuthentication } from '../../../../../features/operations/server/machine';
import { boundedBody, errorResponse, privateJson } from '../../../../../lib/http/security';
export const runtime = 'nodejs';
export const maxDuration = 10;
export async function POST(request: Request) {
    try {
        machineAuthentication(request, process.env.MONITOR_WORKER_SECRET);
        await boundedBody(request, 1024);
        const result = await operationalStatus();
        return privateJson({ data: result }, result.alerts.some(a => a.severity === 'critical') ? 503 : 200);
    } catch (error) { return errorResponse(error); }
}
