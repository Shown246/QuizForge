import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
try{
    const token=(await readFile('.local/journal-token.txt','utf8')).trim();
    if(!/^github_pat_[A-Za-z0-9_]{40,250}$/.test(token))throw new Error('Expected a fine-grained token in the private handoff file.');
    try{process.loadEnvFile('.local/journal-runtime.env');}catch(error){if(error.code!=='ENOENT')throw error;}
    const values={DELETION_JOURNAL_ADAPTER:'github',JOURNAL_GITHUB_REPOSITORY:'Shown246/QuizForge',JOURNAL_GITHUB_REF:'main',JOURNAL_GITHUB_TOKEN:token,JOURNAL_KEY_ID:process.env.JOURNAL_KEY_ID??'dev-journal-v1',JOURNAL_ENCRYPTION_KEY:process.env.JOURNAL_ENCRYPTION_KEY??randomBytes(32).toString('base64')};
    if(values.JOURNAL_ENCRYPTION_KEY===process.env.OUTBOX_ENCRYPTION_KEY)throw new Error('Journal encryption must use a separate key.');
    await writeFile('.local/journal-runtime.env',Object.entries(values).map(([key,value])=>key+'='+JSON.stringify(value)).join('\n')+'\n',{mode:0o600});
    const child=spawn(process.execPath,['node_modules/vitest/vitest.mjs','run','--config','vitest.operations.config.ts'],{stdio:'inherit',windowsHide:true,env:{...process.env,...values,LIVE_JOURNAL_PROOF:'1'}});
    child.once('error',()=>{console.error('Private journal proof process unavailable.');process.exitCode=1;});child.once('exit',code=>{process.exitCode=code??1;});
}catch{console.error('Private journal proof configuration unavailable. Credential values withheld.');process.exitCode=1;}
