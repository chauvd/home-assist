// Synthetic speech only. No microphone, chat, tool or transcription requests.
import * as ort from 'onnxruntime-web';
import { readFile } from 'node:fs/promises';
import { workstationHeaders } from './workstation.mjs';
import {
  createDetector,
  frameSize,
  threshold,
} from '../apps/assistant-web/src/app/wake-detector.ts';

const port = Number(process.env.WEB_PORT ?? 4200);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error('Invalid port');
ort.env.wasm.numThreads = 1;
const detector = await createDetector(ort, (name) =>
  readFile(
    new URL(
      '../apps/assistant-web/public/wake/' + name + '.onnx',
      import.meta.url,
    ),
  ),
);
let seed = 123;
const samples: number[] = [],
  latency: number[] = [];
let misses = 0,
  falseAccepts = 0;
async function evaluate(text: string, positive: boolean) {
  const r = await fetch('http://127.0.0.1:' + port + '/api/speech/synthesize', {
    method: 'POST',
    body: JSON.stringify({ text }),
    headers: { ...workstationHeaders(), 'Content-Type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) throw Error('Piper failed: ' + r.status);
  const wav = Buffer.from(await r.arrayBuffer());
  if (
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.readUInt32LE(24) !== 16000 ||
    wav.readUInt16LE(22) !== 1 ||
    wav.readUInt16LE(34) !== 16
  )
    throw Error('Expected 16 kHz mono PCM');
  const frames = Math.ceil((wav.length - 44) / 2 / frameSize) + 40;
  for (const noise of [0, 0.015]) {
    detector.reset();
    let first = -1,
      peak = 0;
    for (let i = 0; i < frames; i++) {
      const frame = new Float32Array(frameSize);
      for (let j = 0; j < frameSize; j++) {
        const offset = 44 + ((i - 24) * frameSize + j) * 2;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        frame[j] =
          (offset >= 44 && offset + 1 < wav.length
            ? wav.readInt16LE(offset) / 32768
            : 0) +
          noise * (seed / 2147483648 - 1);
      }
      const start = performance.now();
      const score = await detector.score(frame);
      samples.push(performance.now() - start);
      peak = Math.max(peak, score);
      if (score >= threshold && first < 0) first = i;
    }
    if (positive) {
      if (first < 0) misses++;
      else latency.push((first - 23) * 80);
    } else if (first >= 0) falseAccepts++;
    console.log(
      text,
      noise,
      peak.toFixed(3),
      first < 0 ? 'none' : (first - 23) * 80,
    );
  }
}
try {
  for (const phrase of [
    'Hey Jarvis.',
    'Hey, Jarvis!',
    'Hey Jarvis?',
    'Hey Jarvis!',
    'Hey, Jarvis.',
  ])
    await evaluate(phrase, true);
  for (const phrase of [
    'Hey Travis.',
    'Hey Charlie.',
    'List lights.',
    'Why is the sky blue?',
    'The lights are off.',
    'Hey service.',
    'Play jazz.',
    'Hey Travis!',
    'Jarvis.',
  ])
    await evaluate(phrase, false);
  console.log({ misses, falseAccepts, latency });
  samples.sort((a, b) => a - b);
  console.log(
    'Frame latency p95 (ms)',
    samples[Math.floor(samples.length * 0.95)].toFixed(2),
  );
} finally {
  await detector.dispose();
}
