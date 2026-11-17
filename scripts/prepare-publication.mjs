import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {restorePrivateValues} from './operations/private-values.mjs';
// Explicit source allowlist; environment files, keys and generated output are
// never candidates. The audited transport bundle remains in ignored .local.
process.loadEnvFile?.('.env');
for(const filename of ['.local/journal-runtime.env','.local/worker-runtime.env'])try{process.loadEnvFile(filename);}catch(error){if(error.code!=='ENOENT')throw error;}
const roots=['.github','docs','scripts','src','supabase','tests'];
const rootFiles=['.env.example','.gitignore','.npmrc','.nvmrc','Agent.md','AGENTS.md','eslint.config.mjs','next-env.d.ts','next.config.ts','package-lock.json','package.json','playwright.config.ts','playwright.identity.config.ts','playwright.restore.config.ts','README.md','tsconfig.json','vitest.config.ts','vitest.integration.config.ts','vitest.operations.config.ts'];
const paths=[...rootFiles];
async function walk(directory){for(const entry of await readdir(directory,{withFileTypes:true})){if(entry.isSymbolicLink())throw new Error('Unexpected source symlink.');const filename=directory+'/'+entry.name;if(entry.isDirectory()){if(!['.temp','.local','.supabase'].includes(entry.name))await walk(filename);}else{if(!/\.(md|json|mjs|ts|tsx|mts|cts|cjs|css|sql|toml|crt|yml|yaml)$/.test(filename))throw new Error('Unreviewed source asset: '+filename);paths.push(filename);}}}
for(const root of roots)await walk(root);
const secrets=['SUPABASE_ADMIN_KEY','SUPABASE_DB_URL','AUTH_EMAIL_HOOK_SECRET','OUTBOX_ENCRYPTION_KEY','OUTBOX_PREVIOUS_KEYS','EMAIL_WORKER_SECRET','MAINTENANCE_WORKER_SECRET','MONITOR_WORKER_SECRET','BACKUP_WORKER_SECRET','JOURNAL_GITHUB_TOKEN','JOURNAL_ENCRYPTION_KEY','JOURNAL_PREVIOUS_KEYS','SESSION_PROOF_SECRET','SMTP_APP_PASSWORD','SMTP_PASS'].map(key=>process.env[key]).filter(value=>value && value.length>=16);
secrets.push(...await restorePrivateValues());
try{secrets.push((await readFile('.local/vercel-bypass.secret','utf8')).trim());}catch(error){if(error.code!=='ENOENT')throw error;}
const files=[];
for(const filename of paths.sort()){const bytes=await readFile(filename);const content=bytes.toString('utf8');if(!Buffer.from(content).equals(bytes))throw new Error('Non-text source asset requires review.');if(secrets.some(secret=>content.includes(secret)) || /AGE-SECRET-KEY-[A-Z0-9]+/.test(content))throw new Error('Source secret audit failed: '+filename);files.push({path:filename.replaceAll('\\','/'),mode:'100644',type:'blob',content});}
const json=JSON.stringify(files);await mkdir('.local/publication',{recursive:true,mode:0o700});await writeFile('.local/publication/source.json',json,{mode:0o600});
// ASCII-only outer framing survives Windows shell code pages; JSON decoding
// recovers every original UTF-16 code unit before the API receives UTF-8 text.
const chunks=[];for(let i=0;i<json.length;i+=40000){const filename=`.local/publication/chunk-${chunks.length}.json`;await writeFile(filename,JSON.stringify(json.slice(i,i+40000)).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')),{mode:0o600});chunks.push(filename);}
function objectHash(type,bytes){return createHash('sha1').update(type+' '+bytes.length+'\0').update(bytes).digest();}
const tree={};for(const f of files){const parts=f.path.split('/');const name=parts.pop();let node=tree;for(const part of parts)node=node[part]??={};node[name]=objectHash('blob',Buffer.from(f.content,'utf8'));}
function treeHash(node){const entries=Object.entries(node).sort(([an,av],[bn,bv])=>Buffer.compare(Buffer.from(an+(Buffer.isBuffer(av)?'':'/')),Buffer.from(bn+(Buffer.isBuffer(bv)?'':'/'))));return objectHash('tree',Buffer.concat(entries.map(([name,value])=>Buffer.concat([Buffer.from((Buffer.isBuffer(value)?'100644':'40000')+' '+name+'\0'),Buffer.isBuffer(value)?value:treeHash(value)]))));}
const gitTree=treeHash(tree).toString('hex');
await writeFile('.local/publication/manifest.json',JSON.stringify({files:files.length,bytes:Buffer.byteLength(json),sha256:createHash('sha256').update(json).digest('hex'),gitTree,chunks}),{mode:0o600});
console.log(JSON.stringify({files:files.length,bytes:Buffer.byteLength(json),chunks:chunks.length,secretAudit:'passed',directory:path.resolve('.local/publication')}));
