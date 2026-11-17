'use client';
import { useEffect } from 'react';
import { discardTab } from '../../../lib/storage/tab';
import { draftKey } from '../../identity/client/invalidation';
export function ClearRecovery({ owner, id }: { owner: string; id: string }) { useEffect(() => { discardTab(draftKey(owner, 'attempt', id)); }, [owner, id]); return null; }
