import type { LightState } from '@home-assist/contracts';
import type { HomeConfig } from './home.config';
import { type HomeProvider, invalid, record } from './home';
import { registry } from './registry';

import { HomeRest } from './rest';
export class HomeAssistant extends HomeRest implements HomeProvider {
  constructor(
    private readonly config: Pick<HomeConfig, 'origin' | 'token' | 'approved'>,
  ) {
    super({ origin: config.origin, token: config.token });
  }
  listAreas(signal: AbortSignal) {
    return registry(this.config.origin, this.config.token, signal, [
      ...this.config.approved,
    ]);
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
