import type { InferenceHealth } from '@home-assist/contracts';
export const LANGUAGE_MODEL = Symbol('LANGUAGE_MODEL');

export interface ChatContext {
  readonly system: string;
  readonly history: readonly {
    readonly role: 'user' | 'assistant';
    readonly content: string;
  }[];
}

export interface LanguageModel {
  health(): Promise<InferenceHealth>;
  chat(
    message: string,
    signal: AbortSignal,
    context?: ChatContext,
  ): AsyncIterable<string>;
}

export class InferenceError extends Error {
  constructor(
    readonly code:
      'busy' | 'unavailable' | 'timeout' | 'invalid_response' | 'cancelled',
  ) {
    super(code);
  }
}
