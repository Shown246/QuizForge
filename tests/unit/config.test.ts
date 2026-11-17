import { it, expect, vi } from 'vitest';
import { publicConfig } from '../../src/lib/config/public';
it('fails safely for missing settings and exposes only the public allowlist', () => { try {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '');
    expect(() => publicConfig()).toThrow('Missing public Supabase configuration');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'public');
    vi.stubEnv('SUPABASE_ADMIN_KEY', 'secret');
    expect(publicConfig()).toEqual({ url: 'https://example.supabase.co', key: 'public' });
}
finally {
    vi.unstubAllEnvs();
} });
