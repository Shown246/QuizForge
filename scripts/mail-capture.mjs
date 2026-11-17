import { SMTPServer } from 'smtp-server';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
await mkdir('.local/mail', { recursive: true });
const server = new SMTPServer({
    authOptional: true, disabledCommands: ['AUTH', 'STARTTLS'], logger: false,
    onData(stream, session, callback) {
        const chunks = []; let size = 0;
        stream.on('data', chunk => { size += chunk.length; if (size <= 262144) chunks.push(chunk); });
        stream.on('error', () => callback(new Error('Capture failed.')));
        stream.on('end', () => {
            if (size > 262144) return callback(new Error('Capture message too large.'));
            writeFile(`.local/mail/${Date.now()}-${randomUUID()}.eml`, Buffer.concat(chunks), { mode: 0o600 })
                .then(() => { console.log('Captured one development email.'); callback(); }, () => callback(new Error('Capture unavailable.')));
        });
    },
});
server.on('error', () => { console.error('Local SMTP capture unavailable.'); process.exitCode = 1; });
server.listen(2525, '127.0.0.1', () => console.log('Local-only SMTP capture ready on port 2525. Messages saved in ignored .local/mail.'));
