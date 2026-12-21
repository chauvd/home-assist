import {
  InferenceError,
  type LanguageModel,
  type ChatContext,
} from './language-model';
import type { ollamaConfig } from './ollama.config';
import { readLines, parseRecord, readChat, record } from './ollama-response';

export class OllamaProvider implements LanguageModel {
  private active = 0;
  private probe?: Promise<'ready' | 'unavailable'>;
  private readonly shutdown = new AbortController();
  constructor(private readonly config: ReturnType<typeof ollamaConfig>) {}
  onModuleDestroy() {
    this.shutdown.abort();
  }

  private async request(path: string, body: object, signal: AbortSignal) {
    const response = await fetch(this.config.origin + path, {
      method: 'POST',
      signal,
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new InferenceError('unavailable');
    }
    return response;
  }

  private async checkModel(signal: AbortSignal) {
    const { model } = this.config;
    if (!model) throw new InferenceError('unavailable');
    const response = await this.request('/api/show', { model }, signal);
    let json = '';
    for await (const line of readLines(response, 2 * 1024 * 1024, signal))
      json += line + '\n';
    const info = parseRecord(json);
    if (
      'remote_model' in info ||
      'remote_host' in info ||
      !record(info.details) ||
      typeof info.details.format !== 'string' ||
      !info.details.format ||
      !Array.isArray(info.capabilities) ||
      !info.capabilities.includes('completion')
    )
      throw new InferenceError('unavailable');
    return info.capabilities.includes('thinking');
  }

  async health(): ReturnType<LanguageModel['health']> {
    if (!this.config.model) return 'disabled';
    this.probe ??= this.checkModel(
      AbortSignal.any([this.shutdown.signal, AbortSignal.timeout(5000)]),
    )
      .then(
        () => 'ready' as const,
        () => 'unavailable' as const,
      )
      .finally(() => {
        this.probe = undefined;
      });
    return this.probe;
  }

  async *chat(message: string, client: AbortSignal, context?: ChatContext) {
    if (this.active >= this.config.concurrency)
      throw new InferenceError('busy');
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    const signal = AbortSignal.any([client, this.shutdown.signal, timeout]);
    this.active++;
    try {
      signal.throwIfAborted();
      const thinking = await this.checkModel(signal);
      const response = await this.request(
        '/api/chat',
        {
          model: this.config.model,
          stream: true,
          messages: [
            ...(context
              ? [
                  { role: 'system', content: context.system },
                  ...context.history,
                ]
              : []),
            { role: 'user', content: message },
          ],
          ...(thinking ? { think: false } : {}),
          options: { num_predict: 1024 },
        },
        signal,
      );
      yield* readChat(response, signal);
    } catch (error) {
      if (signal.aborted)
        throw new InferenceError(timeout.aborted ? 'timeout' : 'cancelled');
      if (error instanceof InferenceError) throw error;
      throw new InferenceError('unavailable');
    } finally {
      this.active--;
    }
  }
}
