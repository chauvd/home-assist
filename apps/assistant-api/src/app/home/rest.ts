import { record, invalid } from './home';
import { connectionOrigin } from './origin';
import type { HomeConfig } from './home.config';

export class HomeRest {
  constructor(
    private readonly connection: Pick<HomeConfig, 'origin' | 'token'>,
  ) {}
  protected async request(path: string, signal: AbortSignal, body?: object) {
    const { origin, token } = this.connection;
    const destination = await connectionOrigin(origin, signal);
    const response = await fetch(destination + '/api/' + path, {
      redirect: 'error',
      signal,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return invalid();
    }
    const chunks: Buffer[] = [];
    let size = 0;
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) return invalid();
        chunks.push(Buffer.from(value));
      }
    } finally {
      await reader.cancel();
    }
    const result: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
    );

    return result;
  }

  protected async get(path: string, signal: AbortSignal) {
    const result = await this.request(path, signal);
    if (!record(result)) return invalid();
    return result;
  }
}
