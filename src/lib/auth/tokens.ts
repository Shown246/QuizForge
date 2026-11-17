// Supabase Auth preserves this flow prefix in both signed hooks and verifyOtp.
// Keep the complete hash: stripping it breaks eligibility and verification.
export function isEmailTokenHash(value: unknown): value is string {
    return typeof value === 'string' && /^(?:pkce_)?[a-f0-9]{32,256}$/i.test(value);
}
