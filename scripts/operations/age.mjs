import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const exec = promisify(execFile);
export const ageVersion = '1.3.2';
export function agePath() { return process.env.AGE_BINARY ?? path.resolve('.local/tools/age', process.platform === 'win32' ? 'age.exe' : 'age'); }
export async function checkedAge() {
    const { stdout } = await exec(agePath(), ['--version'], { timeout: 5000, windowsHide: true });
    if (stdout.trim() !== `v${ageVersion}` && stdout.trim() !== ageVersion) throw new Error('Expected pinned age version.');
    return agePath();
}
export async function ageProcess(args) {
    const child = spawn(await checkedAge(), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    // Never print age stderr: key paths and provider/file details are private.
    child.stderr.resume();
    const complete = new Promise((resolve, reject) => { child.once('error', () => reject(new Error('Encryption process unavailable.'))); child.once('exit', code => code === 0 ? resolve() : reject(new Error('Encryption process failed.'))); });
    complete.catch(() => {});
    return { child, complete };
}
export async function installAge() {
    if (process.arch !== 'x64' || !['win32','linux'].includes(process.platform)) throw new Error('Install pinned age 1.3.2 manually for this platform and set AGE_BINARY.');
    const platform = process.platform === 'win32' ? 'windows-amd64.zip' : 'linux-amd64.tar.gz';
    const hashes = { 'windows-amd64.zip': 'f48d8f8f9ebe903ab5027ed067652f2cc1db94bc206976430133b905dcd8e8c7', 'linux-amd64.tar.gz': 'cbe24006683f8eb669266162894b9a522a1af52f2665fbc63a4bb032ed26ac10' };
    const response = await fetch(`https://github.com/FiloSottile/age/releases/download/v${ageVersion}/age-v${ageVersion}-${platform}`, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('Pinned age download unavailable.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 30 * 1024 * 1024 || createHash('sha256').update(bytes).digest('hex') !== hashes[platform]) throw new Error('Pinned age download checksum mismatch.');
    const directory = path.resolve('.local/tools'); await mkdir(directory, { recursive: true });
    if (process.platform === 'win32') {
        const { unzipSync } = await import('fflate');
        const files = unzipSync(bytes, { filter: f => /^age\/(age|age-keygen)\.exe$/.test(f.name) && f.originalSize < 20000000 });
        await mkdir(path.join(directory, 'age'), { recursive: true });
        for (const name of ['age.exe','age-keygen.exe']) {
            if (!files[`age/${name}`]) throw new Error('Pinned age archive incomplete.');
            await writeFile(path.join(directory, 'age', name), files[`age/${name}`], { mode: 0o700 });
        }
    } else {
        const filename = path.join(directory, 'age-download.tar.gz'); await writeFile(filename, bytes, { mode: 0o600 });
        try { await exec('tar', ['-xzf', filename, '-C', directory, 'age/age', 'age/age-keygen'], { timeout: 10000 }); }
        finally { const { unlink } = await import('node:fs/promises'); await unlink(filename); }
    }
    await checkedAge(); console.log(`Verified age ${ageVersion}.`);
}
export async function fileDigest(filename) { return createHash('sha256').update(await readFile(filename)).digest('hex'); }
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) installAge().catch(() => { console.error('Pinned age setup failed. Details withheld.'); process.exitCode = 1; });
