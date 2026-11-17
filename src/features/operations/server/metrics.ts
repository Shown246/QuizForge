import 'server-only';
import { after } from 'next/server';
import { safeLog } from '../../../lib/observability/logger';
import { operationalClient } from './client';

export function recordOutcome(action: 'quiz_save' | 'attempt_submit' | 'attempt_check', status: number, requestId: string, startedAt: number) {
    const outcome = status < 400 ? 'ok' : status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : status === 404 ? 'not_found' : status === 409 ? 'conflict' : status === 429 ? 'throttled' : status < 500 ? 'invalid' : 'unavailable';
    safeLog({ requestId, action, outcome: outcome === 'not_found' ? 'forbidden' : outcome === 'throttled' ? 'invalid' : outcome, durationMs: Date.now() - startedAt });
    // The documented Next after hook awaits bounded work after the response.
    // Monitoring never changes the outcome of an already committed learner write.
    after(async () => {
        try {
            const result = await operationalClient(1500).rpc('quizforge_operations', { input: { operation: 'metric', action, outcome } });
            if (result.error) throw new Error('Metric unavailable.');
        } catch { safeLog({ requestId, action: 'metric_record', outcome: 'unavailable', durationMs: 0 }); }
    });
}
