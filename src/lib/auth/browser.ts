'use client';
import { createBrowserClient } from '@supabase/ssr';
import { publicConfig } from '../config/public';
export function browserClient() { const { url, key } = publicConfig(); return createBrowserClient(url, key); }
