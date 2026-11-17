import { readFile, readdir } from 'node:fs/promises';
import {restorePrivateValues} from './operations/private-values.mjs';
for(const filename of ['.local/journal-runtime.env','.local/worker-runtime.env'])try{process.loadEnvFile(filename);}catch(error){if(error.code!=='ENOENT')throw error;}
const secrets = ['SUPABASE_ADMIN_KEY','SUPABASE_DB_URL','AUTH_EMAIL_HOOK_SECRET','OUTBOX_ENCRYPTION_KEY','OUTBOX_PREVIOUS_KEYS','EMAIL_WORKER_SECRET','MAINTENANCE_WORKER_SECRET','MONITOR_WORKER_SECRET','BACKUP_WORKER_SECRET','JOURNAL_GITHUB_TOKEN','JOURNAL_ENCRYPTION_KEY','JOURNAL_PREVIOUS_KEYS','SESSION_PROOF_SECRET','SMTP_APP_PASSWORD','SMTP_PASS'].map(key => process.env[key]).filter(Boolean);
secrets.push(...await restorePrivateValues());
try{secrets.push((await readFile('.local/vercel-bypass.secret','utf8')).trim());}catch(error){if(error.code!=='ENOENT')throw error;}
if (!process.env.SUPABASE_ADMIN_KEY || !process.env.SUPABASE_DB_URL)
    throw new Error('Both operational settings are required for the bundle audit.');
let count = 0;
async function scan(dir) { for (const e of await readdir(dir, { withFileTypes: true })) {
    const path = dir + '/' + e.name;
    if (e.isDirectory())
        await scan(path);
    else if (/\.(js|map|html)$/.test(path)) {
        const text = await readFile(path, 'utf8');
        if (secrets.some(secret => text.includes(secret)))
            throw new Error('An operational credential entered browser output.');
        count++;
    }
} }
await scan(process.argv[2]??'.next/static');
console.log(`Audited ${count} browser assets: no operational credentials.`);
