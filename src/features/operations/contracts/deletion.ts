export type DeletionJob = { id: string; kind: 'quiz_purge' | 'account_purge'; state: 'pending' | 'leased' | 'failed' | 'complete'; step: number; attempts: number; createdAt: string; updatedAt: string; nextAttemptAt: string; error: string | null };
import { uuid } from '../../collections/domain/validation';
export type PendingDeletion = { key: string; revision: number | null };
export function validDeletionPending(v: unknown): v is PendingDeletion { const p = v as PendingDeletion; return !!p && Object.keys(p).length===2 && Object.keys(p).every(k => ['key','revision'].includes(k)) && typeof p.key==='string' && uuid.test(p.key) && (p.revision===null || Number.isSafeInteger(p.revision) && p.revision>0); }
