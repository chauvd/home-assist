// AudioWorklet runs on the audio render thread at 16 kHz. Bound the port
// backlog even if a busy or suspended tab cannot consume incoming samples.
class WakeFrames extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(1280);
    this.offset = 0;
    this.pending = 0;
    this.port.onmessage = () => {
      this.pending--;
    };
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const sample of samples) {
      this.frame[this.offset++] = sample;
      if (this.offset === this.frame.length) {
        if (this.pending >= 5) {
          this.frame.fill(0);
          this.port.postMessage(null);
          return false;
        }
        this.pending++;
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(1280);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('wake-frames', WakeFrames);
