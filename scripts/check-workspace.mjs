import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const manifest = JSON.parse(read('package.json'));
const nodeVersion = read('.nvmrc').trim();

if (manifest.packageManager !== 'pnpm@' + manifest.engines.pnpm) {
  throw new Error('The pnpm pins in package.json disagree');
}
if (process.versions.node !== nodeVersion) {
  console.warn('Recommended Node.js version is ' + nodeVersion);
}

const ignored = [
  '.env',
  'apps/assistant-api/.env.production',
  'secrets/token',
  'infrastructure/home-assistant/.storage/auth',
  'runtime/state',
  'recordings/sample.wav',
  'backups/archive.tar',
  'apps/assistant-web-e2e/playwright/.auth/user.json',
  'test-results/trace.zip',
];
const shared = ['.env.example', '.vscode/settings.json', 'pnpm-lock.yaml'];
for (const path of [...ignored, ...shared]) {
  const result = spawnSync('git', ['check-ignore', '--no-index', '-q', path], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status !== (ignored.includes(path) ? 0 : 1)) {
    throw new Error(result.stderr || 'Unexpected Git ignore rule for ' + path);
  }
}
console.log('Workspace pins and Git ignore checks completed.');
