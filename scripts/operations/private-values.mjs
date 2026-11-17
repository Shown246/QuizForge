import {readFile,readdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
// Extend publication/browser audits to operator-only restore handoff files.
// Return values to the scanner in memory; never print them or load the restore
// target over the application's source configuration.
export async function restorePrivateValues(){
    const values=[];
    try{const config=parseEnv(await readFile('.local/restore-target.env','utf8'));values.push(config.RESTORE_ADMIN_KEY);}catch(error){if(error.code!=='ENOENT')throw error;}
    try{const config=parseEnv(await readFile('.local/load-app.env','utf8'));values.push(config.SUPABASE_ADMIN_KEY,config.SESSION_PROOF_SECRET,config.VERCEL_AUTOMATION_BYPASS_SECRET);}catch(error){if(error.code!=='ENOENT')throw error;}
    try{values.push((await readFile('.local/restore-password.txt','utf8')).trim());}catch(error){if(error.code!=='ENOENT')throw error;}
    try{const fixture=JSON.parse(await readFile('.local/restore-fixture.json','utf8'));for(const user of fixture.users??[])values.push(user.password,user.restorePassword,user.oldAccessToken);}catch(error){if(error.code!=='ENOENT')throw error;}
    try{for(const filename of (await readdir('.local')).filter(f=>/^load-[a-z0-9-]+\.json$/.test(f))){const fixture=JSON.parse(await readFile('.local/'+filename,'utf8'));for(const user of fixture.users??[])values.push(user.password);}}catch(error){if(error.code!=='ENOENT')throw error;}
    return values.filter(value=>typeof value==='string' && value.length>=16 && !value.startsWith('PASTE_'));
}
