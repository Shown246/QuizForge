export type MailPayload = { recipient: string; tokenHash: string; subject: string; text: string; html: string };
export function escapeHtml(value: string) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!); }
export function accountMessage(origin: string, recipient: string, tokenHash: string, action: 'signup' | 'recovery'): MailPayload {
    const url = new URL('/auth/confirm', origin);
    // Fragments never reach HTTP access logs or referrers. GET cannot consume tokens.
    url.hash = new URLSearchParams({ token_hash: tokenHash, type: action }).toString();
    const subject = action === 'signup' ? 'Verify your QuizForge email' : 'Reset your QuizForge password';
    const instruction = action === 'signup' ? 'Verify your email to open your private study workspace.' : 'Continue to choose a new password for your account.';
    return { recipient, tokenHash, subject, text: `${instruction}\n\n${url.href}\n\nSelect Continue on the page. This link expires within one hour and can be used once. If you did not request this email, ignore it.`, html: `<p>${escapeHtml(instruction)}</p><p><a href="${escapeHtml(url.href)}">Continue to QuizForge</a></p><p>This link expires within one hour and can be used once. If you did not request this email, ignore it.</p>` };
}
