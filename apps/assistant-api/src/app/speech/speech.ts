import { outputLanguage } from '../configuration/language';
import { limits } from '../configuration/limits';
export const RECOGNIZER = Symbol('RECOGNIZER');
export const SYNTHESIZER = Symbol('SYNTHESIZER');

interface SpeechDependency {
  health(): Promise<'ready' | 'busy' | 'unavailable'>;
}
export interface SpeechRecognizer extends SpeechDependency {
  transcribe(wav: Buffer, signal: AbortSignal): Promise<string>;
}
export interface SpeechSynthesizer extends SpeechDependency {
  synthesize(text: string, signal: AbortSignal): Promise<Buffer>;
}

export class SpeechError extends Error {
  constructor(
    readonly code:
      | 'invalid_audio'
      | 'invalid_text'
      | 'too_large'
      | 'busy'
      | 'timeout'
      | 'cancelled'
      | 'unavailable'
      | 'invalid_response'
      | 'no_speech'
      | 'language_mismatch',
  ) {
    super(code);
  }
}

export function speechConfig(env: NodeJS.ProcessEnv) {
  function endpoint(service: 'whisper' | 'piper', defaultPort: number) {
    const prefix = service.toUpperCase();
    const name = env[prefix + '_HOST'] ?? '127.0.0.1';
    const number = env[prefix + '_PORT'] ?? String(defaultPort);
    if (
      ![service, '127.0.0.1', 'localhost', '::1'].includes(name) ||
      !/^[1-9]\d{0,4}$/.test(number) ||
      Number(number) > 65535
    )
      throw new Error('Invalid local speech endpoint: ' + service);
    return { host: name, port: Number(number) };
  }
  const timeout = env[limits.speech.key] ?? String(limits.speech.fallback);
  if (!/^[1-9]\d*$/.test(timeout) || Number(timeout) > limits.speech.max)
    throw new Error('Invalid SPEECH_TIMEOUT_MS');
  return {
    language: outputLanguage(env.WHISPER_LANGUAGE),
    whisper: endpoint('whisper', 10300),
    piper: endpoint('piper', 10200),
    timeoutMs: Number(timeout),
  };
}
