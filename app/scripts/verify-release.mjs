import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const marker = Buffer.from('PORTFOLIO_RELEASE_CANARY_6e8c47d2');
const privateFiles = new Set([
  'resume.json', 'film-resume.json', 'running-archive.json',
  'resume.sample.json', 'film-resume.sample.json', 'running-archive.sample.json',
]);
const runtimeSecrets = new Set(['INFLUX_TOKEN', 'TURNSTILE_SECRET_KEY', 'GOOGLE_HEALTH_CLIENT_SECRET', 'GOOGLE_HEALTH_REFRESH_TOKEN']);

class VerificationError extends Error {}

async function verifyTree(root, directory = root, missing = new Set(['server', 'public', 'chunks'])) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    const relative = path.relative(root, file).split(path.sep).join('/');
    const publicOutput = /^(public|\.next\/(static|server\/pages))(\/|$)/.test(relative);
    if (!publicOutput && entry.name === 'node_modules') continue;
    if (/^\.env(?:\.|$)/.test(entry.name) || privateFiles.has(entry.name)) {
      throw new VerificationError('private-file');
    }
    if (entry.isSymbolicLink()) {
      if (publicOutput) throw new VerificationError('public-symlink');
      continue;
    }
    if (entry.isDirectory()) {
      await verifyTree(root, file, missing);
    } else if (entry.isFile()) {
      if (relative === 'server.js' && (await readFile(file)).length) missing.delete('server');
      if (!publicOutput) continue;
      const contents = await readFile(file);
      if (contents.includes(marker)) throw new VerificationError('synthetic-marker');
      if (contents.length && relative.startsWith('public/')) missing.delete('public');
      if (contents.length && relative.startsWith('.next/static/chunks/') && relative.endsWith('.js')) missing.delete('chunks');
    }
  }
  if (directory === root && missing.size) throw new VerificationError(`missing-output: ${[...missing].join(', ')}`);
}

async function verifyImageEnv() {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const entries = JSON.parse(input);
  if (!Array.isArray(entries) || entries.some((entry) => typeof entry !== 'string')) throw new VerificationError('invalid-metadata');
  if (entries.some((entry) => runtimeSecrets.has(entry.split('=', 1)[0]))) throw new VerificationError('runtime-secret');
}

try {
  if (process.argv.length !== 3) throw new Error('Expected image root or --image-env');
  if (process.argv[2] === '--image-env') {
    await verifyImageEnv();
  } else {
    await verifyTree(path.resolve(process.argv[2]));
  }
  console.log('Release verification passed');
} catch (error) {
  const reason = error instanceof VerificationError ? error.message :
    error instanceof SyntaxError ? 'invalid-metadata' : 'inspection-error';
  console.error(`Release verification failed: ${reason}`);
  process.exitCode = 1;
}
