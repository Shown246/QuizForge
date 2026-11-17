const origin = process.env.APP_ORIGIN;
if (origin !== 'http://localhost:3000' || process.env.EMAIL_TRANSPORT !== 'capture') throw new Error('This scheduler is for local capture only.');
async function tick() {
    try {
        const response = await fetch(`${origin}/api/internal/jobs/email`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.EMAIL_WORKER_SECRET}` }, signal: AbortSignal.timeout(28000) });
        console.log(`Local email worker: ${response.ok ? 'completed' : 'retry required'}.`);
    } catch { console.log('Local email worker: connection unavailable; retrying next minute.'); }
}
await tick();
setInterval(tick, 60000);
