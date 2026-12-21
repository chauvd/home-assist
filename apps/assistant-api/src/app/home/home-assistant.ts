import type { LightState } from '@home-assist/contracts';
import type { HomeConfig } from './home.config';
import { type HomeProvider, invalid, record } from './home';
import { registry } from './registry';

export class HomeAssistant implements HomeProvider {
  constructor(
    private readonly config: Pick<HomeConfig, 'origin' | 'token' | 'approved'>,
  ) {}
  private async get(path: string, signal: AbortSignal) {
    const { origin, token } = this.config;
    const response = await fetch(origin + '/api/' + path, {
      redirect: 'error',
      signal,
      headers: { Authorization: 'Bearer ' + token },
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
    if (!record(result)) return invalid();
    return result;
  }
  async health(signal: AbortSignal) {
    const response = await this.get('', signal);
    if (typeof response.message !== 'string') return invalid();
    await registry(this.config.origin, this.config.token, signal);
  }
  async readLight(id: string, signal: AbortSignal): Promise<LightState> {
    if (!this.config.approved.has(id)) return invalid();
    const { entity_id, state, attributes } = await this.get(
      'states/' + id,
      signal,
    );
    if (
      entity_id !== id ||
      !record(attributes) ||
      (state !== 'on' &&
        state !== 'off' &&
        state !== 'unknown' &&
        state !== 'unavailable')
    )
      return invalid();
    const brightness = attributes.brightness ?? null;
    if (
      brightness !== null &&
      (typeof brightness !== 'number' ||
        !Number.isInteger(brightness) ||
        brightness < 0 ||
        brightness > 255)
    )
      return invalid();
    const area = await registry(
      this.config.origin,
      this.config.token,
      signal,
      id,
    );
    return { entityId: id, state, brightness, area };
  }
}
