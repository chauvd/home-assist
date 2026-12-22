import { workstationHeaders } from './workstation.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.WEB_PORT ?? 4200);
assert(Number.isInteger(port) && port > 0 && port <= 65535);
const url = 'http://127.0.0.1:' + port + '/api/speech/';

async function post(path, type, body, status = 200) {
  const response = await fetch(url + path, {
    method: 'POST',
    headers: { ...workstationHeaders(), 'Content-Type': type },
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
    body,
  });
  assert.equal(
    response.status,
    status,
    path + ' returned HTTP ' + response.status,
  );
  return response;
}

const fixture = await readFile(
  new URL('./fixtures/synthetic-en.wav', import.meta.url),
);
const transcript = await (
  await post('transcribe', 'audio/wav', fixture)
).json();
assert.equal(typeof transcript.text, 'string');
assert.match(transcript.text, /sky.*blue.*grass.*green/i);

const audio = await post(
  'synthesize',
  'application/json',
  JSON.stringify({ text: 'Local speech is ready.' }),
);
assert.match(audio.headers.get('content-type') ?? '', /^audio\/wav/);
const wav = Buffer.from(await audio.arrayBuffer());
assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
assert.equal(wav.readUInt32LE(40), wav.length - 44);
assert(wav.length > 44 && wav.subarray(44).some((sample) => sample !== 0));
await post('transcribe', 'audio/wav', Buffer.alloc(10), 400);
await post('transcribe', 'audio/wav', Buffer.alloc(960045), 413);
await post(
  'synthesize',
  'application/json',
  JSON.stringify({ text: 'x'.repeat(501) }),
  413,
);
console.log('Speech checks passed: transcription, synthesis and input limits.');
