import { mkdir, writeFile, unlink, rmdir, access } from 'node:fs/promises';
import { spawn } from 'node:child_process';
const dir = 'src/app/boundary-probe', file = dir + '/page.tsx';
try {
    await access(dir);
    throw new Error('Probe path already exists.');
}
catch (error) {
    if (error.code !== 'ENOENT')
        throw error;
}
await mkdir(dir);
try {
    await writeFile(file, "'use client';\nimport {operationalClient} from '../../features/operations/server/client';\nexport default function Probe(){return <button onClick={()=>operationalClient()}>Probe</button>}\n");
    const { code, output } = await new Promise((resolve, reject) => { const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { env: process.env }); let output = ''; child.stdout.on('data', d => output += d); child.stderr.on('data', d => output += d); child.on('error', reject); child.on('close', code => resolve({ code, output })); });
    if (code === 0 || !output.includes('server-only'))
        throw new Error('The browser import did not fail at the server-only boundary.');
    console.log('Next.js rejects operational code imported into a client component.');
}
finally {
    await unlink(file);
    await rmdir(dir);
}
