'use client';
import { useEffect, useRef, useState } from 'react';
type Turnstile = { render(element: HTMLElement, options: { sitekey: string; callback(token: string): void; 'expired-callback'(): void; 'error-callback'(): void }): string; remove(id: string): void };
export function Captcha() {
    const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    const container = useRef<HTMLDivElement>(null); const [token, setToken] = useState(''); const [message, setMessage] = useState('');
    useEffect(() => {
        if (!sitekey || !container.current) return;
        const target = window as unknown as { turnstile?: Turnstile }; let widget: string | undefined;
        const render = () => { if (container.current && target.turnstile) widget = target.turnstile.render(container.current, { sitekey, callback: setToken, 'expired-callback': () => { setToken(''); setMessage('Verification expired. Please complete it again.'); }, 'error-callback': () => { setToken(''); setMessage('Verification unavailable. Reload to retry.'); } }); };
        const script = document.createElement('script'); script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async = true; script.onload = render; script.onerror = () => setMessage('Verification unavailable. Reload to retry.'); document.head.appendChild(script);
        return () => { if (widget && target.turnstile) target.turnstile.remove(widget); script.remove(); };
    }, [sitekey]);
    if (!sitekey) return null;
    return <><div ref={container} aria-label="Bot verification"/><input type="hidden" name="captchaToken" value={token}/><p role="status">{message}</p></>;
}
