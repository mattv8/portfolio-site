import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'public/wasm/prng-stats.wasm');
const inputs = ['wasm/prng-stats.ts', 'wasm/tsconfig.json', 'scripts/compile-wasm.mjs'].map((file) => resolve(root, file));
const newestInput = Math.max(...inputs.map((file) => statSync(file).mtimeMs));

if (!existsSync(output) || statSync(output).mtimeMs < newestInput) {
  mkdirSync(dirname(output), { recursive: true });
  execFileSync(resolve(root, 'node_modules/.bin/asc'), [inputs[0], '-O3', '--runtime', 'stub', '-o', output], { stdio: 'inherit', cwd: root });
}
