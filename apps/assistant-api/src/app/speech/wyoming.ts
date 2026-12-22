import { outputLanguage } from '../configuration/language';
import { createConnection } from 'node:net';
import { SpeechError } from './speech';

type Data = Record<string, unknown>;
export interface WyomingEvent {
  type: string;
  data: Data;
  payload: Buffer;
}

export function encode(
  type: string,
  data: Data = {},
  payload: Buffer = Buffer.alloc(0),
) {
  const json = Buffer.from(JSON.stringify(data));
  const header = Buffer.from(
    JSON.stringify({
      type,
      data_length: json.length,
      payload_length: payload.length,
    }) + '\n',
  );
  return Buffer.concat([header, json, payload]);
}

function parse(bytes: Buffer): Data {
  try {
    const value: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
    if (value && typeof value === 'object' && !Array.isArray(value))
      return Object.fromEntries(Object.entries(value));
  } catch {
    throw new SpeechError('invalid_response');
  }
  throw new SpeechError('invalid_response');
}

function length(value: unknown, limit: number) {
  if (value === undefined) return 0;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > limit
  )
    throw new SpeechError('invalid_response');
  return value;
}

// Wyoming headers are newline-delimited. JSON extensions and PCM are byte-counted.
export async function* decode(
  source: AsyncIterable<Buffer>,
  probe = false,
): AsyncGenerator<WyomingEvent> {
  let pending = Buffer.alloc(0);
  let remaining = 8 * 1024 * 1024;
  let frames = 0;
  for await (const chunk of source) {
    remaining -= chunk.length;
    if (remaining < 0) throw new SpeechError('invalid_response');
    pending = Buffer.concat([pending, chunk]);
    while (pending.length) {
      const end = pending.indexOf(10);
      if (end > 4096 || (end === -1 && pending.length > 4096))
        throw new SpeechError('invalid_response');
      if (end === -1) break;
      const header = parse(pending.subarray(0, end));
      const { type, data } = header;
      if (
        typeof type !== 'string' ||
        (data != null && (typeof data !== 'object' || Array.isArray(data)))
      )
        throw new SpeechError('invalid_response');
      const start = end + 1;
      // Piper includes the complete voice catalog in its describe response.
      const metadataLimit = probe && type === 'info' ? 128 * 1024 : 16 * 1024;
      const body = start + length(header.data_length, metadataLimit);
      const next = body + length(header.payload_length, 256 * 1024);
      if (pending.length < next) break;
      if (++frames > 4096) throw new SpeechError('invalid_response');
      const extra = body === start ? {} : parse(pending.subarray(start, body));
      yield {
        type,
        data: { ...data, ...extra },
        payload: pending.subarray(body, next),
      };
      pending = pending.subarray(next);
    }
  }
  if (pending.length) throw new SpeechError('invalid_response');
}

export abstract class WyomingClient {
  protected abstract readonly capability: 'asr' | 'tts';
  private active = false;
  private probing = false;
  private readonly shutdown = new AbortController();
  constructor(
    private readonly endpoint: { host: string; port: number },
    private readonly timeoutMs: number | (() => number),
    protected readonly language = outputLanguage(),
  ) {}
  onModuleDestroy() {
    this.shutdown.abort();
  }

  async health(): Promise<'ready' | 'busy' | 'unavailable'> {
    if (this.active || this.probing) return 'busy';
    try {
      await this.request(
        encode('describe'),
        AbortSignal.timeout(2000),
        ({ type, data }) => {
          const items = data[this.capability];
          if (type !== 'info' || !Array.isArray(items) || !items.length)
            throw new SpeechError('invalid_response');
          return true;
        },
        true,
      );
      return 'ready';
    } catch {
      return 'unavailable';
    }
  }

  protected async request<T>(
    request: Buffer,
    client: AbortSignal,
    receive: (event: WyomingEvent) => T | undefined,
    probe = false,
  ): Promise<T> {
    if (this.active) throw new SpeechError('busy');
    const timeout = AbortSignal.timeout(
      typeof this.timeoutMs === 'function' ? this.timeoutMs() : this.timeoutMs,
    );
    const signal = AbortSignal.any([client, timeout, this.shutdown.signal]);
    if (signal.aborted) throw new SpeechError('cancelled');
    const socket = createConnection({ ...this.endpoint, signal });
    if (probe) this.probing = true;
    else this.active = true;
    try {
      socket.write(request);
      for await (const event of decode(socket, probe)) {
        if (event.type === 'error') throw new SpeechError('unavailable');
        const result = receive(event);
        if (result !== undefined) return result;
      }
      throw new SpeechError('invalid_response');
    } catch (error) {
      if (signal.aborted)
        throw new SpeechError(timeout.aborted ? 'timeout' : 'cancelled');
      if (error instanceof SpeechError) throw error;
      throw new SpeechError('unavailable');
    } finally {
      socket.destroy();
      if (probe) this.probing = false;
      else this.active = false;
    }
  }
}
