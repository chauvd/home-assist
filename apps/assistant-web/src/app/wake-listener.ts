import { createDetector, threshold } from './wake-detector';
import { WakeWindow } from './wake-window';
import { playCue } from './voice-audio';

export type WakePhase =
  | 'Preparing voice controls'
  | 'Allow microphone access to continue'
  | 'Starting microphone'
  | 'Waiting for Hey Jarvis'
  | 'Wake detected'
  | 'Listening for request'
  | 'Listening ended';

export async function listenForWake(
  input: string,
  output: string,
  signal: AbortSignal,
  phase: (value: WakePhase) => void,
  currentSound: () => AbortSignal | null,
) {
  signal.throwIfAborted();
  const context: AudioContext & { setSinkId?: (id: string) => Promise<void> } =
    new AudioContext({ sampleRate: 16000 });
  let stream: MediaStream | undefined;
  let node: AudioWorkletNode | undefined;
  let detector: Awaited<ReturnType<typeof createDetector>> | undefined;
  let pending = Promise.resolve();
  const utterance = new WakeWindow();
  let cleanup: () => void = () => undefined;
  let closed = false;
  const release = () => {
    closed = true;
    stream?.getTracks().forEach((t) => t.stop());
    node?.port.close();
    node?.disconnect();
    utterance.clear();
    detector?.reset();
    if (context.state !== 'closed') void context.close().catch(() => undefined);
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    if (output) {
      if (!context.setSinkId) throw Error();
      await context.setSinkId(output);
    }

    if (context.sampleRate !== 16000) throw Error('Unsupported audio rate');
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.numThreads = 1;
    // Load all assets before opening the microphone. No audio goes to a worker
    // or HTTP service while the detector is waiting for the wake phrase.
    await context.audioWorklet.addModule('/wake-frames.js');
    detector = await createDetector(ort, async (name) => {
      const r = await fetch('/wake/' + name + '.onnx', {
        signal,
        redirect: 'error',
        credentials: 'omit',
      });
      if (!r.ok) throw Error();
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength < 1000000 || bytes.byteLength > 1500000)
        throw Error();
      return new Uint8Array(bytes);
    });
    const model = detector;
    signal.throwIfAborted();
    phase('Allow microphone access to continue');
    stream = await navigator.mediaDevices.getUserMedia({
      audio: input ? { deviceId: { exact: input } } : true,
    });
    signal.throwIfAborted();
    phase('Starting microphone');
    if (context.state !== 'running') {
      // A browser may leave resume() pending until a user gesture.
      let timer: number | undefined;
      try {
        await Promise.race([
          context.resume(),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(
              () => reject(new Error('Audio blocked')),
              1500,
            );
          }),
        ]);
      } finally {
        window.clearTimeout(timer);
      }
      signal.throwIfAborted();
    }
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== 'live' || track.muted) throw Error();
    const worklet = new AudioWorkletNode(context, 'wake-frames', {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    node = worklet;
    context.createMediaStreamSource(stream).connect(worklet);
    phase('Waiting for Hey Jarvis');
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      let activated = false,
        cue = false;
      let last = performance.now();
      const fail = () => reject(Error('Wake capture interrupted'));
      const check = window.setInterval(() => {
        if (performance.now() - last > 2500) fail();
      }, 500);
      const stop = () => {
        clearInterval(check);
        fail();
      };
      signal.addEventListener('abort', stop, { once: true });
      track.addEventListener('ended', fail, { once: true });
      track.addEventListener('mute', fail, { once: true });
      worklet.onprocessorerror = fail;
      worklet.port.onmessage = ({ data }: MessageEvent<unknown>) => {
        if (!(data instanceof Float32Array)) {
          fail();
          return;
        }
        last = performance.now();
        if (cue || closed) {
          data.fill(0);
          worklet.port.postMessage(true);
          return;
        }
        // Drop queued frames captured before the cue or a timeout.
        const wasActivated = activated;
        pending = pending
          .then(async () => {
            try {
              if (
                closed ||
                signal.aborted ||
                document.hidden ||
                wasActivated !== activated
              )
                return;
              if (!activated) {
                const score = await model.score(data);
                if (closed || signal.aborted || score < threshold) return;
                model.reset();
                cue = true;
                phase('Wake detected');
                const sound = currentSound();
                if (sound) await playCue('ready', context, signal, sound);
                if (closed || signal.aborted) return;
                cue = false;
                activated = true;
                phase('Listening for request');
                return;
              }
              const result = utterance.push(data);
              if (!result) return;
              activated = false;
              cue = true;
              phase('Listening ended');
              const sound = currentSound();
              try {
                if (sound) await playCue('inactive', context, signal, sound);
                if (closed || signal.aborted || document.hidden) {
                  if (result !== 'timeout') new Uint8Array(result).fill(0);
                  return;
                }
                if (result === 'timeout') {
                  model.reset();
                  cue = false;
                  phase('Waiting for Hey Jarvis');
                } else {
                  closed = true;
                  resolve(result);
                }
              } catch (error) {
                if (result !== 'timeout') new Uint8Array(result).fill(0);
                throw error;
              }
            } finally {
              data.fill(0);
              if (!closed) worklet.port.postMessage(true);
            }
          })
          .catch(fail);
      };
      cleanup = () => {
        clearInterval(check);
        signal.removeEventListener('abort', stop);
        track.removeEventListener('ended', fail);
        track.removeEventListener('mute', fail);
      };
    });
  } finally {
    cleanup();
    signal.removeEventListener('abort', release);
    release();
    await pending;
    await detector?.dispose();
  }
}
