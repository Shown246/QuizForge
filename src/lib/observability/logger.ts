type Outcome = 'ok' | 'invalid' | 'unauthorized' | 'forbidden' | 'conflict' | 'unavailable';
// A positive allowlist deliberately discards arbitrary content, identifiers, URLs and errors.
export function safeLog(input: {
    requestId: string;
    action: string;
    outcome: Outcome;
    durationMs: number;
}) { console.info(JSON.stringify({ requestId: /^[\da-f-]{36}$/i.test(input.requestId) ? input.requestId : 'invalid', action: /^[a-z_.-]{1,64}$/.test(input.action) ? input.action : 'unknown', outcome: ['ok', 'invalid', 'unauthorized', 'forbidden', 'conflict', 'unavailable'].includes(input.outcome) ? input.outcome : 'unavailable', durationMs: Number.isFinite(input.durationMs) ? Math.max(0, Math.round(input.durationMs)) : 0 })); }
