import { encodeVoice, maxSeconds, silenceSeconds } from './voice-audio';
import { frameSize } from './wake-detector';

// Only instantiated after the wake cue. Keep at most 320 ms before sustained
// speech, including the two frames used to confirm the onset.
export class WakeWindow {
  private frames: Float32Array[] = [];
  private age = 0;
  private loud = 0;
  private quiet = 0;
  private speaking = false;
  clear() {
    for (const frame of this.frames) frame.fill(0);
    this.frames = [];
    this.age = this.loud = this.quiet = 0;
    this.speaking = false;
  }
  push(frame: Float32Array): ArrayBuffer | 'timeout' | undefined {
    if (frame.length !== frameSize) throw Error('Invalid audio frame');
    let energy = 0;
    for (const n of frame) energy += n * n;
    const voiced = Math.sqrt(energy / frameSize) >= 0.012;
    this.frames.push(frame.slice());
    if (!this.speaking && this.frames.length > 4) this.frames.shift()?.fill(0);
    this.loud = voiced ? this.loud + 1 : 0;
    if (this.loud >= 2) this.speaking = true;
    this.quiet = voiced ? 0 : this.quiet + 1;
    this.age++;
    if (
      (!this.speaking && this.age >= 63) ||
      this.age * frameSize >= maxSeconds * 16000
    ) {
      this.clear();
      return 'timeout';
    }
    if (!this.speaking || this.quiet * frameSize < silenceSeconds * 16000)
      return;
    const pcm = new Float32Array(this.frames.length * frameSize);
    this.frames.forEach((f, i) => pcm.set(f, i * frameSize));
    this.clear();
    try {
      return encodeVoice(pcm);
    } finally {
      pcm.fill(0);
    }
  }
}
