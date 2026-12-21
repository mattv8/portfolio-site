import { cp, access } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

const standalone = path.join('.next', 'standalone');
for (const [source, destination] of [
  ['public', path.join(standalone, 'public')],
  [path.join('.next', 'static'), path.join(standalone, '.next', 'static')],
]) {
  try {
    await access(source);
  } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  await cp(source, destination, { recursive: true });
}

const child = spawn(process.execPath, [path.join(standalone, 'server.js')], { stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  if (signal) {
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
  } else {
    process.exitCode = code ?? 1;
  }
});
