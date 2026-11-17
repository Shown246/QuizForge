import 'server-only';
import { decryptPayload } from '../../../lib/email/crypto';
import type { Envelope } from '../../../lib/email/crypto';
import type { MailPayload } from '../../../lib/email/template';
import { sendMail } from '../../../lib/email/transport';
import { operationalClient } from '../../operations/server/client';
import { rpcError } from '../../../lib/db/errors';
type Job = Envelope & { id: string; lease: string; eventId: string; digest: string };
async function rpc(input: Record<string, string>) {
    const result = await operationalClient().rpc('quizforge_mail', { input });
    if (result.error) throw rpcError(result.error);
    return result.data;
}
export async function deliverBatch() {
    const claim = await operationalClient().rpc('quizforge_mail_claim');
    if (claim.error) throw rpcError(claim.error);
    const jobs = claim.data as unknown as Job[];
    const settled = await Promise.allSettled(jobs.map(async job => {
        // Enqueue AAD includes provider event ID, returned only to the worker.
        const payload = decryptPayload(job, `${job.eventId}:${job.digest}`) as MailPayload;
        const prepared = await rpc({ operation: 'prepare', id: job.id, lease: job.lease, tokenHash: payload.tokenHash }) as { state: string; budgetWarning?: boolean };
        if (prepared.state !== 'ready') return prepared.state;
        let outcome = 'sent';
        try { await sendMail(payload, job.id); }
        catch (error) { const code = (error as { responseCode?: number }).responseCode; outcome = code && code >= 500 ? 'failed' : 'retry'; }
        await rpc({ operation: 'finish', id: job.id, lease: job.lease, outcome });
        return prepared.budgetWarning ? `${outcome}_budget_warning` : outcome;
    }));
    if (settled.some(result => result.status === 'rejected')) throw new Error('Email batch could not finish.');
    const outcomes = settled.map(result => result.status === 'fulfilled' ? result.value : 'failed');
    return { processed: jobs.length, outcomes };
}
