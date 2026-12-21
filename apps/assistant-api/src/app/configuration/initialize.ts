import { randomBytes } from 'node:crypto';
import { mkdirSync, copyFileSync, constants, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export function initialize(root: string) {
  const directory = resolve(root, 'local');
  mkdirSync(directory, { mode: 0o700 });
  copyFileSync(
    resolve(root, 'assistant.example.json'),
    resolve(directory, 'assistant.json'),
    constants.COPYFILE_EXCL,
  );
  writeFileSync(
    resolve(directory, 'operator.key'),
    randomBytes(32).toString('hex'),
    { flag: 'wx', mode: 0o600 },
  );
}
