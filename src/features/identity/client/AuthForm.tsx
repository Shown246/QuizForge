'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { invalidateAccount } from './invalidation';
import { Captcha } from './Captcha';
import { clearGuestData } from '../../guest/client/storage';
type Action = 'sign-up' | 'sign-in' | 'resend' | 'recovery' | 'reset' | 'reauthenticate' | 'sign-out';
export function AuthForm({ action }: { action: Action }) {
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [cooldown, setCooldown] = useState(0);
    useEffect(() => { if (!cooldown) return; const timer = setTimeout(() => setCooldown(cooldown - 1), 1000); return () => clearTimeout(timer); }, [cooldown]);
    const email = ['sign-up', 'sign-in', 'resend', 'recovery'].includes(action);
    const password = ['sign-up', 'sign-in', 'reset', 'reauthenticate'].includes(action);
    const labels: Record<Action, string> = { 'sign-up': 'Create account', 'sign-in': 'Sign in', resend: 'Resend verification email', recovery: 'Request recovery email', reset: 'Set new password', reauthenticate: 'Confirm password', 'sign-out': 'Sign out' };
    return <form onSubmit={async event => {
        event.preventDefault(); setBusy(true); setMessage('');
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        try {
            const response = await fetch(`/api/auth/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
            const body = await response.json();
            if (!response.ok) { setMessage(body.error.message); if (response.status === 429) setCooldown(60); return; }
            if (action === 'sign-in' || action === 'sign-up') clearGuestData();
            if (['sign-out', 'reset'].includes(action)) invalidateAccount();
            if (action === 'sign-in') {
                try { if (sessionStorage.getItem('quizforge:owner') && sessionStorage.getItem('quizforge:owner') !== body.data.owner) invalidateAccount(); } catch { invalidateAccount(); }
            }
            if (body.data.redirect) { window.location.assign(body.data.redirect); return; }
            setMessage(body.data.message); if (action === 'resend' || action === 'recovery') setCooldown(60);
        } catch { setMessage('Connection unavailable. Your email is still here; please retry.'); }
        finally { const field = form.elements.namedItem('password'); if (field instanceof HTMLInputElement) field.value = ''; setBusy(false); }
    }}>
        {email && <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>}
        {password && <label>{action === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" autoComplete={action === 'sign-up' || action === 'reset' ? 'new-password' : 'current-password'} minLength={8} maxLength={1024} required /></label>}
        {email && <Captcha/>}
        <p role="status" aria-live="polite">{message}</p>
        <button disabled={busy || cooldown > 0}>{busy ? 'Please wait…' : cooldown ? `Retry in ${cooldown}s` : labels[action]}</button>
        {action === 'sign-in' && <p><Link href="/recover">Forgot password?</Link> · <Link href="/sign-up">Create account</Link> · <Link href="/verify-email">Verify email</Link></p>}
    </form>;
}
