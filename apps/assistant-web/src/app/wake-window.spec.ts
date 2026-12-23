import { expect, it } from 'vitest';
import { WakeWindow } from './wake-window';
import { frameSize } from './wake-detector';
const frame = (value = 0) => new Float32Array(frameSize).fill(value);
it('discards a false trigger including a single click after five seconds', () => {
  const w = new WakeWindow();
  for (let i = 0; i < 62; i++)
    expect(w.push(frame(i === 6 ? 1 : 0))).toBeUndefined();
  expect(w.push(frame())).toBe('timeout');
});
it('keeps a bounded post-wake pre-roll and finishes after two seconds of silence', () => {
  const w = new WakeWindow();
  for (let i = 0; i < 20; i++) w.push(frame());
  w.push(frame(0.4));
  w.push(frame(0.4));
  for (let i = 0; i < 24; i++) expect(w.push(frame())).toBeUndefined();
  const wave = w.push(frame());
  expect(wave).toBeInstanceOf(ArrayBuffer);
  if (wave instanceof ArrayBuffer)
    expect(wave.byteLength).toBe(44 + 29 * frameSize * 2);
});
it('drops unfinished speech at the safety limit and clears on interruption', () => {
  const w = new WakeWindow();
  w.push(frame(1));
  w.push(frame(1));
  w.clear();
  for (let i = 0; i < 13; i++) expect(w.push(frame())).toBeUndefined();
  for (let i = 13; i < 374; i++) w.push(frame(1));
  expect(w.push(frame(1))).toBe('timeout');
});

it('restarts the two-second pause when speech resumes', () => {
  const w = new WakeWindow();
  w.push(frame(0.4));
  w.push(frame(0.4));
  for (let i = 0; i < 24; i++) expect(w.push(frame())).toBeUndefined();
  w.push(frame(0.4));
  for (let i = 0; i < 24; i++) expect(w.push(frame())).toBeUndefined();
  expect(w.push(frame())).toBeInstanceOf(ArrayBuffer);
});
