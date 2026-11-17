import 'server-only';
import { operationalClient } from './client';
import { operationalAlerts, type OperationalSnapshot } from '../domain/alerts';
export async function operationalStatus() {
    const result = await operationalClient(3000).rpc('quizforge_operations', { input: { operation: 'snapshot' } });
    if (result.error || !result.data) throw new Error('Operational status unavailable.');
    const snapshot = result.data as unknown as OperationalSnapshot;
    return { snapshot, alerts: operationalAlerts(snapshot) };
}
