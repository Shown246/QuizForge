import 'server-only';
import nodemailer from 'nodemailer';
import type { MailPayload } from './template';
export async function sendMail(payload: MailPayload, jobId: string) {
    const capture = process.env.EMAIL_TRANSPORT === 'capture';
    if (!capture && process.env.EMAIL_TRANSPORT !== 'gmail') throw new Error('Email transport must be explicitly configured.');
    if (capture && process.env.NODE_ENV === 'production' && process.env.APP_ORIGIN !== 'http://localhost:3000') throw new Error('Capture is restricted to local development.');
    if (!capture && (!process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD)) throw new Error('Missing SMTP configuration.');
    const from = capture ? 'QuizForge <quizforge@example.invalid>' : `QuizForge <${process.env.SMTP_USER}>`;
    const transport = nodemailer.createTransport({
        host: capture ? '127.0.0.1' : 'smtp.gmail.com', port: capture ? 2525 : 465, secure: !capture,
        auth: capture ? undefined : { user: process.env.SMTP_USER, pass: process.env.SMTP_APP_PASSWORD },
        ignoreTLS: capture, connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 8000,
        logger: false, debug: false,
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const result = await Promise.race([
            transport.sendMail({ from, to: payload.recipient, subject: payload.subject, text: payload.text, html: payload.html, messageId: `<${jobId}@quizforge.invalid>`, disableFileAccess: true, disableUrlAccess: true }),
            new Promise<never>((_, reject) => { timer = setTimeout(() => { transport.close(); reject(new Error('SMTP_DEADLINE')); }, 10_000); }),
        ]);
        if (!result.accepted?.length) throw new Error('SMTP_NOT_ACCEPTED');
    } finally { if (timer) clearTimeout(timer); transport.close(); }
}
