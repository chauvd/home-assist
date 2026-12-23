import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const folder = new URL('../apps/assistant-web/public/wake/', import.meta.url);
const hashes = {
  melspectrogram:
    'ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f',
  embedding_model:
    '70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f',
  'hey_jarvis_v0.1':
    '94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb',
};
const [action, port, ...extra] = process.argv.slice(2);
if (
  action !== undefined &&
  (action !== '--verify-served' ||
    !port ||
    !/^[1-9]\d{0,4}$/.test(port) ||
    Number(port) > 65535 ||
    extra.length)
)
  throw Error('Expected --verify-served with a loopback port');
if (!port) await mkdir(folder, { recursive: true });
for (const [name, digest] of Object.entries(hashes)) {
  const file = new URL(name + '.onnx', folder);
  let bytes = port
    ? await servedModel(port, name)
    : await readFile(file).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
  const missing = !bytes;
  if (!bytes && !port) {
    const response = await fetch(
      'https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/' +
        name +
        '.onnx',
      { signal: AbortSignal.timeout(60000) },
    );
    if (!response.ok) throw Error('Wake model download failed');
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== digest)
    throw Error('Unexpected artifact: ' + name);
  if (missing) await writeFile(file, bytes, { flag: 'wx' });
  console.log('Verified', name);
}

async function servedModel(port, name) {
  const response = await fetch(
    'http://127.0.0.1:' + port + '/wake/' + name + '.onnx',
    { redirect: 'error', signal: AbortSignal.timeout(10000) },
  );
  if (!response.ok) throw Error('Missing served wake model');
  return Buffer.from(await response.arrayBuffer());
}
