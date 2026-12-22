import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const marker = Buffer.from('PORTFOLIO_RELEASE_CANARY_6e8c47d2');
const privateFiles = new Set([
  'resume.json', 'film-resume.json', 'running-archive.json',
  'resume.sample.json', 'film-resume.sample.json', 'running-archive.sample.json',
]);
const runtimeSecrets = new Set(['INFLUX_TOKEN', 'TURNSTILE_SECRET_KEY']);

async function verifyTree(root, directory = root) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    const relative = path.relative(root, file);
    const publicOutput = /^(public|\.next\/(static|server\/pages))(\/|$)/.test(relative.split(path.sep).join('/'));
    if (!publicOutput && entry.name === 'node_modules') continue;
    if (/^\.env(?:\.|$)/.test(entry.name) || privateFiles.has(entry.name)) {
      throw new Error('Unexpected private file');
    }
    if (entry.isSymbolicLink()) {
      if (publicOutput) throw new Error('Symlink in public output');
      continue;
    }
    if (entry.isDirectory()) {
      await verifyTree(root, file);
    } else if (entry.isFile() && publicOutput && (await readFile(file)).includes(marker)) {
      throw new Error('Synthetic marker found in public output');
    }
  }
}

async function verifyImageEnv() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const entries = JSON.parse(input);
  if (!Array.isArray(entries) || entries.some((entry) => typeof entry !== 'string')) throw new Error('Invalid image environment');
  if (entries.some((entry) => runtimeSecrets.has(entry.split('=', 1)[0]))) throw new Error('Runtime secret name found in image environment');
}

try {
  if (process.argv.length !== 3) throw new Error('Expected image root or --image-env');
  if (process.argv[2] === '--image-env') {
    await verifyImageEnv();
  } else {
    const root = path.resolve(process.argv[2]);
    if (!(await stat(root)).isDirectory()) throw new Error('Image root is not a directory');
    await verifyTree(root);
  }
  console.log('Release verification passed');
} catch {
  console.error('Release verification failed');
  process.exitCode = 1;
}
