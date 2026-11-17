import {spawn} from 'node:child_process';
const [stage,ref]=process.argv.slice(2);
if(!['delete','restore'].includes(stage) || !/^[a-z]{20}$/.test(ref??''))throw new Error('Specify delete/restore and the separate restore project reference.');
process.loadEnvFile('.local/journal-runtime.env');
const child=spawn(process.execPath,['node_modules/vitest/vitest.mjs','run','tests/operations/restore.live.mjs','--config','vitest.operations.config.ts'],{windowsHide:true,stdio:'inherit',env:{...process.env,LIVE_RESTORE_STAGE:stage,RESTORE_EXPECTED_REF:ref}});
child.once('error',()=>{console.error('Controlled drill process unavailable.');process.exitCode=1;});child.once('exit',code=>{process.exitCode=code??1;});
