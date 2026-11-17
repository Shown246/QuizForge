import {cp,copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {restoreTarget} from './restore-target.mjs';
const ref=process.argv[2];
const proof=JSON.parse(await readFile('.local/restore-proof.json','utf8'));
if(ref!==proof.targetRef || !proof.purgesComplete)throw new Error('Completed isolated restore required.');
const target=await restoreTarget(proof.sourceRef,ref);
const directory=path.resolve('.local/restore-app');
if(path.dirname(directory)!==path.resolve('.local'))throw new Error('Unexpected build directory.');
await mkdir(directory,{recursive:true,mode:0o700});await cp('src',path.join(directory,'src'),{recursive:true});
await mkdir(path.join(directory,'docs'),{recursive:true});
for(const filename of ['quizforge-import.example.json','quizforge-import.schema.json'])await copyFile('docs/'+filename,path.join(directory,'docs',filename));
for(const filename of ['next.config.ts','next-env.d.ts','tsconfig.json','package.json','package-lock.json'])await copyFile(filename,path.join(directory,filename));
const env={};
const allowed=new Set(['path','pathext','systemroot','windir','comspec','userprofile','temp','tmp','localappdata','appdata','number_of_processors','processor_architecture']);
for(const [key,value]of Object.entries(process.env))if(allowed.has(key.toLowerCase()))env[key]=value;
Object.assign(env,{NEXT_TELEMETRY_DISABLED:'1',APP_ORIGIN:'http://127.0.0.1:3001',NEXT_PUBLIC_SUPABASE_URL:target.url,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:target.publishableKey,SUPABASE_ADMIN_KEY:target.adminKey,SESSION_PROOF_SECRET:randomBytes(32).toString('base64'),LIVE_RESTORE_BROWSER:'1'});
function run(args,extra={}){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,args,{windowsHide:true,stdio:'inherit',env:{...env,...extra}});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(new Error('Isolated restore browser step failed.')));});}
await run(['node_modules/next/dist/bin/next','build',directory],{NODE_ENV:'production'});
// Audit the independent output using the same full private-value inventory.
await run(['--env-file=.env','scripts/check-browser-secrets.mjs',path.join(directory,'.next/static')]);
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start',directory,'-H','127.0.0.1','-p','3001'],{windowsHide:true,stdio:'ignore',env:{...env,NODE_ENV:'production'}});
server.once('error',()=>{});
try{
    let ready=false;for(let i=0;i<40;i++){try{const r=await fetch(env.APP_ORIGIN+'/sign-in');if(r.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,500));}
    if(!ready)throw new Error('Isolated restored application unavailable.');
    await run(['node_modules/@playwright/test/cli.js','test','--config','playwright.restore.config.ts']);
    await writeFile('.local/restore-browser-proof.json',JSON.stringify({verifiedAt:new Date().toISOString(),targetRef:ref,desktop:true,mobile:true,productionBuild:true,pinnedReview:true,progress:true,ownerIsolation:true,deletionUnavailable:true,loopbackOnly:true},null,2)+'\n',{mode:0o600});
}finally{server.kill();}
