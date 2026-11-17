import 'server-only';
export function appOrigin() { const value = process.env.APP_ORIGIN; if (!value)
    throw new Error('Missing APP_ORIGIN.'); const url = new URL(value); if (url.origin !== value || !['http:', 'https:'].includes(url.protocol))
    throw new Error('Invalid APP_ORIGIN.'); return value; }
