import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dir = join(homedir(), '.home-assist', 'pairing');
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (process.argv.length !== 2 || process.env.ASSISTANT_SATELLITES_FILE)
  throw Error('Local pairing is unavailable. Use Home Assistant sign-in.');
const code = randomBytes(16).toString('hex');
const digest = createHash('sha256').update(code).digest('hex');
writeFileSync(join(dir, digest), '', { flag: 'wx', mode: 0o600 });
// Display only in the operator's interactive terminal.
process.stdout.write(code + '\n');
