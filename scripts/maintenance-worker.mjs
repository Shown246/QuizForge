// Local caller for the same machine-authenticated route used by a scheduler.
const origin = process.env.APP_ORIGIN;
const secret = process.env.MAINTENANCE_WORKER_SECRET;
if (!origin || !secret || secret.length < 32) throw new Error('Missing maintenance worker configuration.');
try {
    const response = await fetch(new URL('/api/internal/jobs/maintenance',origin),{method:'POST',headers:{Authorization:`Bearer ${secret}`},signal:AbortSignal.timeout(29000)});
    if (!response.ok) throw new Error('Worker invocation failed.');
    const value=await response.json(); console.log(`Maintenance invocation: ${value.data.processed} slices, ${value.data.failed} failures.`);
} catch { console.error('Maintenance invocation failed; inspect safe job state and heartbeat.'); process.exitCode=1; }
