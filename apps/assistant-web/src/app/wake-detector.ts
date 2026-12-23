import type { InferenceSession } from 'onnxruntime-web';

// openWakeWord v0.5.1 streaming geometry. Each 80 ms step produces eight
// mel frames, one 96-value embedding and a probability over 16 embeddings.
export const frameSize = 1280;
export const threshold = 0.97;
export const modelNames = [
  'melspectrogram',
  'embedding_model',
  'hey_jarvis_v0.1',
] as const;

export async function createDetector(
  ort: typeof import('onnxruntime-web'),
  load: (name: string) => Promise<Uint8Array>,
) {
  const sessions: InferenceSession[] = [];
  const pcm = new Float32Array(frameSize + 480);
  const mel = new Float32Array(76 * 32);
  const embeddings = new Float32Array(16 * 96);
  let count = 0;
  function reset() {
    pcm.fill(0);
    mel.fill(1);
    embeddings.fill(0);
    count = 0;
  }
  async function dispose() {
    reset();
    await Promise.all(sessions.splice(0).map((s) => s.release()));
  }
  try {
    for (const name of modelNames) {
      sessions.push(
        await ort.InferenceSession.create(await load(name), {
          executionProviders: ['wasm'],
        }),
      );
    }
  } catch (error) {
    await dispose();
    throw error;
  }
  async function infer(
    index: number,
    values: Float32Array,
    dims: number[],
    length: number,
  ) {
    const session = sessions[index];
    const outputs = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', values, dims),
    });
    const data = outputs[session.outputNames[0]].data;
    if (!(data instanceof Float32Array) || data.length !== length)
      throw Error('Invalid wake model output');
    return data;
  }
  reset();
  return {
    dispose,
    reset,
    async score(frame: Float32Array) {
      if (frame.length !== frameSize) throw Error('Invalid wake frame');
      pcm.copyWithin(0, frameSize);
      for (let i = 0; i < frameSize; i++)
        pcm[480 + i] = Math.round(Math.max(-1, Math.min(1, frame[i])) * 32767);
      const spec = await infer(0, pcm, [1, pcm.length], 256);
      mel.copyWithin(0, 256);
      for (let i = 0; i < 256; i++)
        mel[mel.length - 256 + i] = spec[i] / 10 + 2;
      embeddings.copyWithin(0, 96);
      embeddings.set(await infer(1, mel, [1, 76, 32, 1], 96), 15 * 96);
      const score = (await infer(2, embeddings, [1, 16, 96], 1))[0];
      if (!Number.isFinite(score) || score < 0 || score > 1)
        throw Error('Invalid wake score');
      return ++count >= 5 ? score : 0;
    },
  };
}
