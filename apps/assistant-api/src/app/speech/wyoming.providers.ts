import {
  SpeechError,
  type SpeechRecognizer,
  type SpeechSynthesizer,
} from './speech';
import { encode, WyomingClient } from './wyoming';
import { inputFormat, readWave, writeWave } from './wave';

export class WhisperRecognizer
  extends WyomingClient
  implements SpeechRecognizer
{
  protected readonly capability = 'asr';
  async transcribe(wav: Buffer, signal: AbortSignal) {
    const pcm = readWave(wav);
    const frames = [
      encode('transcribe', { language: this.language.code }),
      encode('audio-start', inputFormat),
    ];
    for (let i = 0; i < pcm.length; i += 3200) {
      frames.push(
        encode('audio-chunk', inputFormat, pcm.subarray(i, i + 3200)),
      );
    }
    frames.push(encode('audio-stop'));
    return this.request(
      Buffer.concat(frames),
      signal,
      ({ type, data, payload }) => {
        if (
          type !== 'transcript' ||
          payload.length ||
          typeof data.text !== 'string' ||
          data.text.length > 4096
        )
          throw new SpeechError('invalid_response');
        if (!data.text.trim()) throw new SpeechError('no_speech');
        if (
          (data.language != null &&
            (typeof data.language !== 'string' ||
              data.language.toLowerCase().split(/[-_]/)[0] !==
                this.language.code)) ||
          !this.language.accepts(data.text)
        )
          throw new SpeechError('language_mismatch');
        return data.text.trim();
      },
    );
  }
}

export class PiperSynthesizer
  extends WyomingClient
  implements SpeechSynthesizer
{
  protected readonly capability = 'tts';
  async synthesize(text: string, signal: AbortSignal) {
    if (typeof text !== 'string' || !text.trim())
      throw new SpeechError('invalid_text');
    if (text.length > 500) throw new SpeechError('too_large');
    if (!this.language.accepts(text))
      throw new SpeechError('language_mismatch');
    const chunks: Buffer[] = [];
    let rate = 0;
    let bytes = 0;
    return this.request(
      encode('synthesize', { text }),
      signal,
      ({ type, data, payload }) => {
        if (type === 'audio-stop' && bytes && !payload.length)
          return writeWave(Buffer.concat(chunks), rate);
        if (
          data.width !== 2 ||
          data.channels !== 1 ||
          typeof data.rate !== 'number' ||
          !Number.isInteger(data.rate) ||
          data.rate < 8000 ||
          data.rate > 48000
        )
          throw new SpeechError('invalid_response');
        if (type === 'audio-start' && !rate && !payload.length) {
          rate = data.rate;
          return;
        }
        if (
          type !== 'audio-chunk' ||
          rate !== data.rate ||
          !payload.length ||
          payload.length % 2
        )
          throw new SpeechError('invalid_response');
        bytes += payload.length;
        if (bytes > rate * 2 * 60) throw new SpeechError('too_large');
        chunks.push(payload);
      },
    );
  }
}
