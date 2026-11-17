import 'server-only';
import { operationalClient } from './client';
import { type DeletionJournal, type Tombstone } from './journal';
import { deletionJournal } from './journal-adapter';
import type { Json } from '../../../lib/db/database.types';
type Job = { id: string; lease: string; kind: 'quiz_purge' | 'account_purge' | 'retention'; step: number; subjectId: string; tombstone: Tombstone | null };
async function rpc(input: Record<string, Json>) {
    const result = await operationalClient(3000).rpc('quizforge_maintenance', { input });
    if (result.error) throw new Error('Maintenance state unavailable.');
    return result.data as { data?: Job | null; state?: string; step?: number };
}
export async function maintenanceBatch(journalFactory: () => DeletionJournal = deletionJournal, jobId?: string) {
    const deadline = Date.now() + 12000; let processed = 0; let failed = 0;
    // Sequential small claims bound DB load and wall time; further invocations
    // continue the persisted steps. No external IO occurs inside a DB transaction.
    while (processed < 8 && Date.now() < deadline) {
        const job = (await rpc({ operation: 'claim', ...(jobId?{jobId}:{}) })).data; if (!job) break;
        let error = 'STEP_FAILED';
        try {
            if (job.kind === 'retention') {
                await rpc({ operation: 'retention', id: job.id, lease: job.lease });
                // An unavailable journal cannot block database retention, but
                // still records a failed invocation for operator attention.
                error = 'JOURNAL_UNAVAILABLE'; await journalFactory().cleanup();
            } else {
                error = 'JOURNAL_UNAVAILABLE';
                const journal = journalFactory(); const receipt = await journal.persist(job.tombstone!);
                if (!/^(local-v1:[a-f0-9]{64}|github-v1:[0-9]{1,20}:[a-f0-9]{64})$/.test(receipt.receipt) || !Number.isFinite(Date.parse(receipt.expiresAt)) || Date.parse(receipt.expiresAt) < Date.now() + 7 * 86400000) throw new Error('Unverified journal receipt.');
                if (job.step === 0) await rpc({ operation: 'journal', id: job.id, lease: job.lease, receipt: receipt.receipt });
                else if (job.kind === 'account_purge' && job.step === 2) {
                    error = 'AUTH_UNAVAILABLE';
                    const client = operationalClient(3000); const removed = await client.auth.admin.deleteUser(job.subjectId);
                    if (removed.error && removed.error.status !== 404) throw new Error('Identity removal unavailable.');
                    const probe = await client.auth.admin.getUserById(job.subjectId);
                    if (probe.data.user || !probe.error || probe.error.status !== 404) throw new Error('Identity removal unconfirmed.');
                    await rpc({ operation: 'auth-removed', id: job.id, lease: job.lease });
                } else { error = 'STEP_FAILED'; await rpc({ operation: 'advance', id: job.id, lease: job.lease }); }
            }
        } catch {
            failed++;
            await rpc({ operation: 'fail', id: job.id, lease: job.lease, error });
        }
        processed++;
    }
    await rpc({ operation: 'heartbeat', success: failed === 0 });
    return { processed, failed };
}
