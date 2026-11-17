import {writeFile} from 'node:fs/promises';
import {target} from '../database.mjs';
try{
    const config=process.env.CONFIG;
    const allowed=['APP_ORIGIN','NEXT_PUBLIC_SUPABASE_URL','SUPABASE_DB_URL','BACKUP_PROJECT_REF','BACKUP_AGE_RECIPIENT','BACKUP_MAX_ARCHIVE_BYTES','ARTIFACT_BUDGET_BYTES','BACKUP_WORKER_SECRET','MONITOR_WORKER_SECRET','VERCEL_AUTOMATION_BYPASS_SECRET'];
    if(!config || config.length>16384)throw new Error();
    const seen=new Set();for(const line of config.split(/\r?\n/)){if(!line.trim() || line.startsWith('#'))continue;const key=line.split('=',1)[0];if(!allowed.includes(key) || seen.has(key))throw new Error();seen.add(key);}
    if(allowed.some(key=>!seen.has(key)))throw new Error();
    await writeFile('.env',config,{flag:'wx',mode:0o600});process.loadEnvFile('.env');
    const origin=new URL(process.env.APP_ORIGIN),app=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
    if(origin.protocol!=='https:' || origin.origin!==process.env.APP_ORIGIN || app.hostname!==`${process.env.BACKUP_PROJECT_REF}.supabase.co` || !/^age1[0-9a-z]{58}$/.test(process.env.BACKUP_AGE_RECIPIENT??''))throw new Error();
    for(const name of ['BACKUP_WORKER_SECRET','MONITOR_WORKER_SECRET','VERCEL_AUTOMATION_BYPASS_SECRET'])if((process.env[name]??'').length<32)throw new Error();
    const maximum=Number(process.env.BACKUP_MAX_ARCHIVE_BYTES),budget=Number(process.env.ARTIFACT_BUDGET_BYTES);
    if(!Number.isSafeInteger(maximum) || maximum<32768 || !Number.isSafeInteger(budget) || budget<=0 || budget>500000000 || 8*maximum>0.85*budget)throw new Error();
    target();console.log('Private backup configuration validated; no decryption key is present.');
}catch{console.error('Invalid or missing BACKUP_CONFIGURATION repository secret. Values withheld.');process.exitCode=1;}
