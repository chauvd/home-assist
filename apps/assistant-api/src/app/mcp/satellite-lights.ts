import type { LightObservation } from '@home-assist/contracts';
import { ServiceUnavailableException, HttpException } from '@nestjs/common';
import type { NamedLight } from '../agent/satellite-intent';
import { SettingsError } from '../configuration/settings';
import { record, invalid } from '../home/home';
import type { HomeConfig } from '../home/home.config';
import { connectionOrigin } from '../home/origin';
import { HomeRest } from '../home/rest';
import { haosRead } from './haos';
import { createMcpLightReader } from './http';

export const SATELLITE_LIGHTS = Symbol('satellite lights');
export interface SatelliteLights {
  lookup(
    signal: AbortSignal,

    actorToken?: string,
  ): Promise<{
    lights: NamedLight[];
    state: (
      id: string,
      signal: AbortSignal,
      permit?: (signal: AbortSignal) => Promise<boolean>,
    ) => Promise<LightObservation>;
  }>;
}

class LightReference extends HomeRest {
  async read(id: string, signal: AbortSignal) {
    const row = await this.get('states/' + id, signal);
    if (row.entity_id !== id || !record(row.attributes)) return invalid();
    const name = row.attributes.friendly_name;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 255 ||
      /\p{Cc}/u.test(name)
    )
      return invalid();
    const value = row.attributes.brightness;
    const brightness =
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 255
        ? value
        : undefined;
    return { name, state: row.state, brightness };
  }
}

export function satelliteLights(
  config: HomeConfig | null,
  env: NodeJS.ProcessEnv,
): SatelliteLights | null {
  const enabled = env.ASSISTANT_SATELLITE_MCP;
  const writes = env.ASSISTANT_BROWSER_LIGHT_WRITES ?? 'false';
  if (
    !['true', 'false'].includes(writes) ||
    (writes === 'true' &&
      (enabled !== 'true' ||
        env.ASSISTANT_BROWSER_LIGHTS !== 'true' ||
        (env.API_BIND_HOST !== '127.0.0.1' &&
          env.API_BIND_HOST !== 'assistant-ingress') ||
        !config?.writer ||
        config.writer.lights.size !== 1 ||
        config.writer.scenes.size !== 0))
  )
    throw new SettingsError(
      'Browser writes require paired local lighting with one writable light and no scenes',
    );
  if (enabled === undefined || enabled === 'false') return null;
  if (
    enabled !== 'true' ||
    !config ||
    config.approved.size !== 1 ||
    !config.origin.startsWith('http://')
  )
    throw new SettingsError(
      'Satellite MCP requires one approved light and a local HTTP origin',
    );
  const [id] = config.approved;
  const aliases = (env.ASSISTANT_LIGHT_ALIASES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    aliases.length > 8 ||
    aliases.some((s) => s.length > 80 || /\p{Cc}/u.test(s))
  )
    throw new SettingsError('Invalid satellite light aliases');
  const { origin, token: defaultToken } = config;
  let active = 0;
  async function bounded<T>(work: () => Promise<T>) {
    if (active >= 4) throw new HttpException('busy', 429);
    active++;
    try {
      return await work();
    } catch {
      throw new ServiceUnavailableException();
    } finally {
      active--;
    }
  }
  return {
    lookup(signal, token = defaultToken) {
      return bounded(async () => {
        const endpoint = await connectionOrigin(origin, signal);
        const reference = await new LightReference({
          origin: endpoint,
          token,
        }).read(id, signal);
        return {
          lights: [
            {
              id,
              name: reference.name,
              aliases,
            },
          ],
          state: (
            target: string,
            stop: AbortSignal,
            permit?: (signal: AbortSignal) => Promise<boolean>,
          ) =>
            bounded(async () => {
              if (target !== id) return invalid();
              const reader = createMcpLightReader(
                { endpoint: endpoint + '/api/mcp', bearer: token },
                id,
                haosRead(id, reference.name, permit),
              );
              const result = await reader.readLight(id, stop);
              if (
                (result.state !== 'on' && result.state !== 'off') ||
                result.state !== reference.state
              )
                return invalid();
              return result.state === 'on' && reference.brightness !== undefined
                ? { state: 'on' as const, brightness: reference.brightness }
                : { state: result.state };
            }),
        };
      });
    },
  };
}
