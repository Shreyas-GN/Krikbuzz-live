// One-command local dev: runs the Node server (migrations apply on startup) and the Vite app together.
import { spawn, spawnSync } from 'node:child_process';

const run = (cmd, cwd) => spawn(cmd, { cwd, shell: true, stdio: 'inherit' });

const children = [run('npm run dev', 'server'), run('npx vite', 'frontend')];

let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    // taskkill /T ends the whole process tree (npm -> node -> tsx) on Windows.
    if (process.platform === 'win32') spawnSync(`taskkill /pid ${c.pid} /T /F`, { shell: true, stdio: 'ignore' });
    else c.kill('SIGTERM');
  }
  process.exit(code);
};
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
for (const c of children) c.on('exit', (code) => stop(code ?? 0));

console.log('[dev] open http://localhost:5173  (Ctrl+C stops both)');
