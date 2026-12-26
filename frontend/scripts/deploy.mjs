// Builds the frontend against the hosted API and uploads dist/ to Cloudflare Pages.
// Usage: npm run deploy   (override the API with VITE_API_URL, the project with PAGES_PROJECT)
import { spawnSync } from 'node:child_process';

const API_URL = process.env.VITE_API_URL || 'https://krikbuzz-live-2v4z.onrender.com';
const PROJECT = process.env.PAGES_PROJECT || 'krikbuzzlive';

function run(cmd, args, env = {}) {
  console.log(`\n> ${cmd} ${args.join(' ')}`);
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, ...env },
  });
  if (res.status !== 0) {
    console.error(`\nDeploy aborted: "${cmd} ${args.join(' ')}" exited with ${res.status}.`);
    process.exit(res.status ?? 1);
  }
}

run('npm', ['run', 'build'], { VITE_API_URL: API_URL });
run('npx', ['wrangler', 'pages', 'deploy', 'dist', '--project-name', PROJECT, '--branch', 'main', '--commit-dirty=true']);
console.log(`\nDeployed. Live at https://${PROJECT}.pages.dev (visitors may need one reload).`);
