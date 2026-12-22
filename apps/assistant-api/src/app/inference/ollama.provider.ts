import { outputLanguage } from '../configuration/language';
import { setTimeout as delay } from 'node:timers/promises';
import type { InferenceHealth } from '@home-assist/contracts';
import {
  InferenceError,
  type LanguageModel,
  type ChatContext,
} from './language-model';
import type { ollamaConfig } from './ollama.config';
import { readLines, parseRecord, readChat, record } from './ollama-response';

export class OllamaProvider implements LanguageModel {
  private active = 0;
  private probe?: Promise<InferenceHealth>;
  private warming?: Promise<void>;
  private readonly shutdown = new AbortController();
  constructor(
    private readonly config: ReturnType<typeof ollamaConfig>,
    private readonly language = outputLanguage(),
  ) {}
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
    const info = await this.json(response, signal);
    return this.capabilities(info);
  }

  private async json(response: Response, signal: AbortSignal) {
    let json = '';
    for await (const line of readLines(response, 2 * 1024 * 1024, signal))
      json += line + '\n';
    return parseRecord(json);
  }

  private capabilities(info: Record<string, unknown>) {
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

  onApplicationBootstrap() {
    if (!this.config.model || !this.config.warmup || this.warming) return;
    const start = performance.now();
    const signal = AbortSignal.any([
      this.shutdown.signal,
      AbortSignal.timeout(this.config.timeoutMs),
    ]);
    this.warming = this.warm(signal)
      .then(
        () => 'ready',
        () => (signal.aborted ? 'cancelled' : 'failed'),
      )
      .then((outcome) => {
        this.warming = undefined;
        console.info(
          JSON.stringify({
            event: 'inference.warmup',
            outcome,
            durationMs: Math.round(performance.now() - start),
          }),
        );
      });
  }

  private async warm(signal: AbortSignal) {
    // Compose starts the services independently. Only retry availability checks.
    let thinking = false;
    for (const wait of [0, 1000, 3000, 8000]) {
      if (wait) await delay(wait, undefined, { signal });
      try {
        thinking = await this.checkModel(signal);
        break;
      } catch (error) {
        if (signal.aborted || wait === 8000 || error instanceof InferenceError)
          throw error;
      }
    }
    const response = await this.request(
      '/api/chat',
      {
        model: this.config.model,
        stream: false,
        keep_alive: this.config.keepAliveSeconds,
        messages: [{ role: 'user', content: 'Reply OK.' }],
        ...(thinking ? { think: false } : {}),
        options: { num_predict: 1 },
      },
      signal,
    );
    const result = await this.json(response, signal);
    if (
      result.done !== true ||
      !record(result.message) ||
      result.message.role !== 'assistant' ||
      typeof result.message.content !== 'string' ||
      typeof result.eval_count !== 'number' ||
      result.eval_count < 1
    )
      throw new InferenceError('invalid_response');
  }

  private async inspect(model: string): Promise<InferenceHealth> {
    const signal = AbortSignal.any([
      this.shutdown.signal,
      AbortSignal.timeout(5000),
    ]);
    try {
      await this.checkModel(signal);
    } catch {
      return { status: 'unavailable', readiness: 'unavailable' };
    }
    if (this.warming) return { status: 'ready', readiness: 'warming' };
    try {
      const response = await fetch(this.config.origin + '/api/ps', {
        signal,
        redirect: 'error',
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new InferenceError('unavailable');
      }
      const { models } = await this.json(response, signal);
      if (
        !Array.isArray(models) ||
        !models.every((m) => record(m) && typeof m.name === 'string')
      )
        throw new InferenceError('invalid_response');
      const name = model.split('/').pop()?.includes(':')
        ? model
        : model + ':latest';
      const loaded = models.some((m) => m.name === name || m.name === model);
      return {
        status: 'ready',
        readiness: loaded ? 'ready' : this.active ? 'warming' : 'cold',
      };
    } catch {
      return { status: 'ready', readiness: 'unknown' };
    }
  }

  async health(): Promise<InferenceHealth> {
    if (!this.config.model)
      return { status: 'disabled', readiness: 'disabled' };
    this.probe ??= this.inspect(this.config.model).finally(() => {
      this.probe = undefined;
    });
    return this.probe;
  }

  private async waitForWarmup(signal: AbortSignal) {
    const warming = this.warming;
    if (!warming) return;
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      void warming.then(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      });
    });
  }

  async *chat(message: string, client: AbortSignal, context?: ChatContext) {
    if (this.active >= this.config.concurrency)
      throw new InferenceError('busy');
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    const signal = AbortSignal.any([client, this.shutdown.signal, timeout]);
    this.active++;
    try {
      signal.throwIfAborted();
      await this.waitForWarmup(signal);
      signal.throwIfAborted();
      const thinking = await this.checkModel(signal);
      const response = await this.request(
        '/api/chat',
        {
          model: this.config.model,
          stream: true,
          keep_alive: this.config.keepAliveSeconds,
          messages: [
            {
              role: 'system',
              content: [
                context?.system,
                'Always reply in ' +
                  this.language.name +
                  ' (' +
                  this.language.code +
                  '). Keep this language even when the input uses another language.',
              ]
                .filter(Boolean)
                .join('\n'),
            },
            ...(context?.history ?? []),
            { role: 'user', content: message },
          ],
          ...(thinking ? { think: false } : {}),
          options: { num_predict: 1024 },
        },
        signal,
      );
      for await (const part of readChat(response, signal)) {
        if (!this.language.accepts(part))
          throw new InferenceError('invalid_response');
        yield part;
      }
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
