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

const readiness = await fetch(new URL('../health/dependencies', url), {
  headers: workstationHeaders(),
  redirect: 'error',
  signal: AbortSignal.timeout(15000),
});
assert.equal(readiness.status, 200, 'Dependency probe failed');
const services = await readiness.json();
assert.equal(services.recognition, 'ready', 'Whisper readiness');
assert.equal(services.synthesis, 'ready', 'Piper readiness');
const fixture = await readFile(
  new URL('./fixtures/synthetic-en.wav', import.meta.url),
);
const start = performance.now();
const transcript = await (
  await post('transcribe', 'audio/wav', fixture)
).json();
assert.equal(typeof transcript.text, 'string');
assert.match(transcript.text, /sky.*blue.*grass.*green/i);

console.log(
  'Whisper transcription (ms)',
  Math.round(performance.now() - start),
);

async function verifySynthesis(text) {
  const began = performance.now();
  const audio = await post(
    'synthesize',
    'application/json',
    JSON.stringify({ text }),
  );
  assert.match(audio.headers.get('content-type') ?? '', /^audio\/wav/);
  assert.equal(audio.headers.get('cache-control'), 'no-store');
  const wav = Buffer.from(await audio.arrayBuffer());
  assert.ok(wav.length > 44 && wav.length % 2 === 0);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt32LE(16), 16);
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  const rate = wav.readUInt32LE(24);
  assert.ok(rate >= 8000 && rate <= 48000);
  assert.equal(wav.readUInt32LE(28), rate * 2);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  const durationMs = ((wav.length - 44) * 500) / rate;
  assert.ok(
    durationMs <= 60000 && wav.subarray(44).some((sample) => sample !== 0),
  );
  console.log('Piper synthesis', {
    elapsedMs: Math.round(performance.now() - began),
    rate,
    durationMs: Math.round(durationMs),
  });
  return wav;
}
// Optional end-to-end recognition evaluation. No transcript reaches chat or tools.
if (process.argv.includes('--commands')) {
  let correct = 0;
  let total = 0;
  for (const text of [
    'List lights.',
    'List all lights.',
    'Show me the lights.',
    'Show all lights.',
    'List flights.',
    'Why is the sky blue?',
  ]) {
    const voice = await verifySynthesis(text);
    assert.equal(
      voice.readUInt32LE(24),
      16000,
      'Command evaluation requires 16 kHz Piper output',
    );
    for (const [leading, trailing] of [
      [0, 0],
      [150, 1000],
      [500, 1000],
    ]) {
      const sample = Buffer.concat([
        voice.subarray(0, 44),
        Buffer.alloc(32 * leading),
        voice.subarray(44),
        Buffer.alloc(32 * trailing),
      ]);
      sample.writeUInt32LE(sample.length - 8, 4);
      sample.writeUInt32LE(sample.length - 44, 40);
      const start = performance.now();
      const response = await post('transcribe', 'audio/wav', sample);
      const { text: actual } = await response.json();
      assert.equal(typeof actual, 'string');
      const normalize = (value) =>
        value
          .toLowerCase()
          .replace(/[.!?,]/g, '')
          .trim()
          .replace(/\s+/g, ' ');
      const match = normalize(actual) === normalize(text);
      if (match) correct++;
      total++;
      console.log({
        text,
        leading,
        trailing,
        match,
        elapsedMs: Math.round(performance.now() - start),
      });
    }
  }
  console.log('Exact synthetic phrases:', correct, 'of', total);
  if (correct !== total) process.exitCode = 1;
}
await verifySynthesis('Local speech is ready.');
await verifySynthesis(
  'The desk light is on at fifty percent. The reading was verified.',
);
await post('transcribe', 'audio/wav', Buffer.alloc(10), 400);
await post('transcribe', 'audio/wav', Buffer.alloc(960045), 413);
await post(
  'synthesize',
  'application/json',
  JSON.stringify({ text: 'x'.repeat(501) }),
  413,
);
console.log('Speech checks passed: transcription, synthesis and input limits.');
