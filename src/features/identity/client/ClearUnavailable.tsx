'use client';
import { useEffect } from 'react';
import { clearPrivateState } from './invalidation';
export function ClearUnavailable() { useEffect(() => { clearPrivateState(); },[]); return null; }
