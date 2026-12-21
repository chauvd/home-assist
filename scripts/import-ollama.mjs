import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  copyFile,
  link,
  lstat,
  mkdir,
  readdir,
  unlink,
  constants,
} from 'node:fs/promises';
import { join } from 'node:path';

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function inspect(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

let copied = 0;
let reused = 0;
async function migrate(relative) {
  const source = join('/source', relative);
  const target = join('/models', relative);
  const input = await inspect(source);
  const existing = await inspect(target);
  if (input?.isDirectory()) {
    if (!existing) await mkdir(target);
    else if (!existing.isDirectory())
      throw new Error('Unsafe destination directory');
    for (const name of await readdir(source))
      await migrate(join(relative, name));
    return;
  }
  if (!input?.isFile() || (existing && !existing.isFile()))
    throw new Error('Expected regular model files');
  const blob = /^blobs\/sha256-([0-9a-f]{64})$/.exec(relative);
  if (relative.startsWith('blobs/') && !blob)
    throw new Error(
      'Unexpected or incomplete blob. Finish native downloads before importing.',
    );
  const expected = blob ? blob[1] : await digest(source);
  if (existing) {
    if ((await digest(target)) !== expected)
      throw new Error('Existing model data differs. No files overwritten.');
    reused++;
    return;
  }
  // Publish each verified file atomically, without replacing an existing tag.
  const temp = join('/models', '.import-' + randomUUID());
  await copyFile(source, temp, constants.COPYFILE_EXCL);
  try {
    if ((await digest(temp)) !== expected)
      throw new Error('Model file verification failed');
    await link(temp, target);
    copied++;
  } finally {
    await unlink(temp);
  }
}

for (const dir of ['blobs', 'metadata', 'manifests', 'manifests-v2']) {
  if (await inspect(join('/source', dir))) await migrate(dir);
}
if (!copied && !reused) throw new Error('No model files found');
console.log('Verified model files:', { copied, reused });
