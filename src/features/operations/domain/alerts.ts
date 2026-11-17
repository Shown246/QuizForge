export type Heartbeat = { name: string; lastSuccessAt: string | null; failureCount: number };
export type Capacity = { metric: string; used: number; allowance: number; measuredAt: string };
export type OperationalSnapshot = {
    observedAt: string;
    databaseBytes: number;
    mail: { pending: number; oldestSeconds: number | null; retries: number; failed: number; sends24h: number };
    maintenance: { pending: number; failed: number; oldestSeconds: number | null };
    heartbeats: Heartbeat[];
    capacity: Capacity[];
    metrics: { action: string; outcome: string; count: number }[];
};
export type Alert = { code: string; severity: 'warning' | 'critical'; value?: number };
// Positive projection: alert payloads never contain request data or identifiers.
export function operationalAlerts(snapshot: OperationalSnapshot, now = Date.now()): Alert[] {
    const alerts: Alert[] = [];
    if (snapshot.mail.oldestSeconds !== null && snapshot.mail.oldestSeconds > 300) alerts.push({ code: 'MAIL_AGE', severity: 'critical', value: snapshot.mail.oldestSeconds });
    if (snapshot.mail.failed > 0) alerts.push({ code: 'MAIL_FAILED', severity: 'critical', value: snapshot.mail.failed });
    if (snapshot.mail.sends24h >= 300) alerts.push({ code: 'MAIL_BUDGET', severity: snapshot.mail.sends24h >= 400 ? 'critical' : 'warning', value: snapshot.mail.sends24h });
    if (snapshot.maintenance.failed > 0) alerts.push({ code: 'MAINTENANCE_FAILED', severity: 'critical', value: snapshot.maintenance.failed });
    if (snapshot.maintenance.oldestSeconds !== null && snapshot.maintenance.oldestSeconds > 86400) alerts.push({ code: 'PURGE_AGE', severity: 'critical', value: snapshot.maintenance.oldestSeconds });
    for (const [name, seconds] of [['backup', 26 * 3600], ['email_worker', 300], ['maintenance_worker', 300]] as const) {
        const heartbeat = snapshot.heartbeats.find(h => h.name === name);
        const age = heartbeat?.lastSuccessAt ? (now - Date.parse(heartbeat.lastSuccessAt)) / 1000 : Infinity;
        if (!Number.isFinite(age) || age > seconds) alerts.push({ code: `${name.toUpperCase()}_STALE`, severity: 'critical' });
        if (heartbeat && heartbeat.failureCount >= 3) alerts.push({ code: `${name.toUpperCase()}_FAILURES`, severity: 'critical', value: heartbeat.failureCount });
    }
    const expected = ['database_bytes', 'transfer_bytes', 'artifact_bytes', 'runner_minutes', 'mail_messages'];
    for (const metric of expected) {
        const observation = snapshot.capacity.find(c => c.metric === metric);
        if (!observation || !Number.isFinite(observation.allowance) || observation.allowance <= 0 || !Number.isFinite(observation.used) || observation.used < 0 || !Number.isFinite(Date.parse(observation.measuredAt)) || now - Date.parse(observation.measuredAt) > 86400000 || Date.parse(observation.measuredAt) > now + 60000) {
            alerts.push({ code: `CAPACITY_UNKNOWN_${metric.toUpperCase()}`, severity: 'warning' }); continue;
        }
        const percent = 100 * observation.used / observation.allowance;
        const threshold = percent >= 95 ? 95 : percent >= 85 ? 85 : percent >= 70 ? 70 : null;
        if (threshold) alerts.push({ code: `CAPACITY_${metric.toUpperCase()}_${threshold}`, severity: threshold >= 85 ? 'critical' : 'warning', value: Math.round(percent * 10) / 10 });
    }
    for (const action of ['quiz_save', 'attempt_submit']) {
        const failed = snapshot.metrics.filter(m => m.action === action && m.outcome === 'unavailable').reduce((n, m) => n + m.count, 0);
        if (failed >= 3) alerts.push({ code: `${action.toUpperCase()}_FAILURES`, severity: 'critical', value: failed });
    }
    return alerts;
}
