const rate = 16000;
export const silenceSeconds = 2;
const sampleIntervalMs = 40;
export const maxSeconds = 30;
export function encodeVoice(samples: Float32Array) {
  if (!samples.length || samples.length > rate * maxSeconds)
    throw Error('Invalid duration');
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wav);
  const label = (offset: number, text: string) =>
    new Uint8Array(wav, offset, text.length).set(
      new TextEncoder().encode(text),
    );
  label(0, 'RIFF');
  view.setUint32(4, wav.byteLength - 8, true);
  label(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, 'data');
  view.setUint32(40, wav.byteLength - 44, true);
  samples.forEach((n, i) =>
    view.setInt16(
      44 + i * 2,
      Math.max(-32768, Math.min(32767, Math.round(n * 32768))),
      true,
    ),
  );
  return wav;
}

// Sample the local microphone envelope every 40 ms. Require sustained
// sound before silence can end a turn. A short click alone cannot submit.
export function pauseDetector() {
  let loud = 0,
    quiet = 0,
    started = false;
  return (rms: number) => {
    if (rms >= 0.012) {
      quiet = 0;
      if (++loud >= 4) started = true;
    } else {
      loud = 0;
      if (started) quiet++;
    }
    return quiet * sampleIntervalMs >= silenceSeconds * 1000;
  };
}

export async function playCue(
  kind: 'ready' | 'inactive',
  context: AudioContext,
  signal: AbortSignal,
  sound?: AbortSignal,
) {
  signal.throwIfAborted();
  if (sound?.aborted) return;
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.connect(volume).connect(context.destination);
  const start = context.currentTime;
  const ready = kind === 'ready';
  tone.frequency.setValueAtTime(ready ? 660 : 520, start);
  tone.frequency.linearRampToValueAtTime(ready ? 880 : 330, start + 0.09);
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(0.065, start + 0.01);
  volume.gain.linearRampToValueAtTime(0, start + 0.16);
  await new Promise<void>((resolve, reject) => {
    const silence = () => tone.stop();
    const cancel = () => {
      sound?.removeEventListener('abort', silence);
      reject(signal.reason);
    };
    sound?.addEventListener('abort', silence, { once: true });
    tone.onended = () => {
      sound?.removeEventListener('abort', silence);
      signal.removeEventListener('abort', cancel);
      resolve();
    };
    signal.addEventListener('abort', cancel, { once: true });
    tone.start(start);
    tone.stop(start + 0.16);
  });
}

export async function captureVoice(
  device: string,
  signal: AbortSignal,
  ready: () => void,
  speaker = '',
) {
  signal.throwIfAborted();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: device ? { deviceId: { exact: device } } : true,
  });
  let context: AudioContext | undefined;
  let interval: number | undefined;
  const release = () => stream.getTracks().forEach((track) => track.stop());
  try {
    signal.throwIfAborted();
    context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    signal.addEventListener('abort', release, { once: true });
    const output: AudioContext & { setSinkId?: (id: string) => Promise<void> } =
      context;
    if (speaker) {
      if (!output.setSinkId) throw Error('Selected speaker unavailable');
      await output.setSinkId(speaker);
      signal.throwIfAborted();
    }
    await context.resume();
    signal.throwIfAborted();
    const samples = new Float32Array(analyser.fftSize);
    const paused = pauseDetector();
    const recorder = new MediaRecorder(stream);
    const track = stream.getAudioTracks()[0];
    if (!track || track.readyState !== 'live' || track.muted)
      throw Error('Microphone unavailable');
    // Complete the cue before recording or starting pause detection.
    await playCue('ready', context, signal);
    signal.throwIfAborted();
    if (track.readyState !== 'live' || track.muted)
      throw Error('Microphone unavailable');
    const clip = await new Promise<Blob>((resolve, reject) => {
      const chunks: Blob[] = [];
      let bytes = 0;
      let finished = false;
      const began = performance.now();
      const finish = () => {
        if (performance.now() - began >= maxSeconds * 1000) {
          fail();
          return;
        }
        if (
          recorder.state === 'recording' &&
          stream.getAudioTracks().some((t) => t.readyState === 'live')
        ) {
          clearTimeout(timer);
          clearInterval(interval);
          finished = true;
          recorder.stop();
          release();
        }
      };
      const fail = () => {
        clean();
        reject(Error('Recording interrupted'));
        if (recorder.state !== 'inactive') recorder.stop();
      };
      const timer = window.setTimeout(fail, maxSeconds * 1000);
      const clean = () => {
        clearTimeout(timer);
        track.removeEventListener('ended', fail);
        track.removeEventListener('mute', fail);
        signal.removeEventListener('abort', fail);
      };
      track.addEventListener('ended', fail);
      track.addEventListener('mute', fail);
      signal.addEventListener('abort', fail, { once: true });
      recorder.ondataavailable = ({ data }) => {
        bytes += data.size;
        if (bytes > 4 * 1024 * 1024) {
          fail();
          return;
        }
        chunks.push(data);
      };
      recorder.onerror = fail;
      recorder.onstop = () => {
        clean();
        if (!finished || !bytes) reject(Error('No recording'));
        else resolve(new Blob(chunks, { type: recorder.mimeType }));
      };
      try {
        recorder.start(250);
        interval = window.setInterval(() => {
          analyser.getFloatTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += sample * sample;
          if (paused(Math.sqrt(sum / samples.length))) finish();
        }, sampleIntervalMs);
        ready();
      } catch (error) {
        clean();
        reject(error);
      }
    });
    clearInterval(interval);
    signal.throwIfAborted();
    const decoder = new OfflineAudioContext(1, 1, rate);
    const buffer = await decoder.decodeAudioData(await clip.arrayBuffer());
    signal.throwIfAborted();
    if (buffer.length > rate * maxSeconds) throw Error('Oversized recording');
    return encodeVoice(buffer.getChannelData(0));
  } finally {
    signal.removeEventListener('abort', release);
    clearInterval(interval);
    release();
    if (context) void context.close().catch(() => undefined);
  }
}
