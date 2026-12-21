export const LANGUAGE_MODEL = Symbol('LANGUAGE_MODEL');

export interface LanguageModel {
  health(): Promise<'ready' | 'disabled' | 'unavailable'>;
  chat(message: string, signal: AbortSignal): AsyncIterable<string>;
}

export class InferenceError extends Error {
  constructor(
    readonly code:
      'busy' | 'unavailable' | 'timeout' | 'invalid_response' | 'cancelled',
  ) {
    super(code);
  }
}
