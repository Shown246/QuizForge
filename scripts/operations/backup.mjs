import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, unlink, writeFile, stat } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from '../database.mjs';
import { ageProcess, ageVersion } from './age.mjs';
import { snapshotLines } from './snapshot.mjs';
export async function encryptedExport(db, output, options) {
    const recipient = process.env.BACKUP_AGE_RECIPIENT;
    if (!/^age1[0-9a-z]{58}$/.test(recipient ?? '')) throw new Error('A separate age public backup recipient is required.');
    const filename = path.resolve(output); await mkdir(path.dirname(filename), { recursive:true,mode:0o700 });
    const probe = await open(filename, 'wx', 0o600); await probe.close();
    let child;let logicalBytes=0;let sourceProtocolBytes=0;
    // pg 8.23.1 exposes its PostgreSQL protocol stream here. Count lengths only;
    // never retain or log packets/content. This excludes TLS/IP overhead and is
    // distinct from both compressed storage and provider-billed transfer.
    const sourceStream=db.connection?.stream;
    const onData=chunk=>{sourceProtocolBytes+=chunk.length;};
    try {
        if(!sourceStream?.on)throw new Error('Pinned PostgreSQL transfer instrumentation unavailable.');
        sourceStream.on('data',onData);
        const process = await ageProcess(['--encrypt','--recipient',recipient]); child = process.child;
        let manifest; let snapshotAt;
        async function* observed() { for await (const line of snapshotLines(db, options)) { const size=Buffer.byteLength(line);if(size>8*1024*1024)throw new Error('Archive row exceeds reviewed restore bound.');logicalBytes+=size;if(logicalBytes>2*1024*1024*1024)throw new Error('Logical export exceeds reviewed restore bound.');const record = JSON.parse(line); if (record.type === 'header') snapshotAt = record.snapshotAt; if (record.type === 'manifest') manifest = record; yield line; } }
        const maximum=options?.maximumBytes ?? 512*1024*1024;
        if(!Number.isSafeInteger(maximum) || maximum<32768 || maximum>512*1024*1024)throw new Error('Invalid measured archive allowance.');
        let encryptedBytes=0;
        const bounded=new Transform({transform(chunk,encoding,callback){encryptedBytes+=chunk.length;callback(encryptedBytes>maximum-16384?new Error('Encrypted export exceeds allocated storage.'):null,chunk);}});
        await Promise.all([pipeline(Readable.from(observed()), createGzip({ level:9 }), child.stdin), pipeline(child.stdout,bounded,createWriteStream(filename,{flags:'r+',mode:0o600})), process.complete]);
        const info = await stat(filename); if (info.size < 100 || !manifest) throw new Error('Incomplete encrypted export.');
        const signature = await open(filename,'r'); try { const bytes=Buffer.alloc(22);await signature.read(bytes,0,22,0);if (!bytes.toString().startsWith('age-encryption.org/v1\n')) throw new Error('Invalid encrypted export header.'); } finally {await signature.close();}
        const digest = createHash('sha256'); for await (const chunk of createReadStream(filename)) digest.update(chunk);
        const receipt = { version:1,snapshotAt,encryptedBytes:info.size,logicalBytes,sourceProtocolBytes,sha256:digest.digest('hex'),manifestHash:createHash('sha256').update(JSON.stringify(manifest)).digest('hex'),ageVersion,uploaded:false };
        await writeFile(filename+'.receipt.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
        return receipt;
    } catch (error) { child?.kill(); await unlink(filename).catch(()=>{}); throw error; }
    finally {sourceStream?.off?.('data',onData);}
}
async function main() {
    const projectRef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').hostname.split('.')[0];
    if (process.env.BACKUP_PROJECT_REF !== projectRef || !/^[a-z]{20}$/.test(projectRef)) throw new Error('Explicit backup project reference required.');
    const output = process.argv[2]; if (!output?.endsWith('.age')) throw new Error('Specify a new encrypted .age output path.');
    const db = await connect();
    try {
        await db.query("begin isolation level repeatable read read only; set local statement_timeout='30s'; set local idle_in_transaction_session_timeout='60s'");
        const maximumBytes=Number(process.env.BACKUP_MAX_ARCHIVE_BYTES);
        const receipt = await encryptedExport(db,output,{projectRef,maximumBytes,commit:/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA ?? '')?process.env.GITHUB_SHA:null});
        await db.query('commit'); console.log(JSON.stringify(receipt));
    } catch (error) { await db.query('rollback'); throw error; } finally {await db.end();}
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main().catch(()=>{console.error('Encrypted export failed. No backup success recorded; private details withheld.');process.exitCode=1;});
