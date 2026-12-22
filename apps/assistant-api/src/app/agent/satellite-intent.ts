import { BadRequestException } from '@nestjs/common';
import type { SatelliteTurn } from '@home-assist/contracts';
import { record } from '../home/home';

export function parseTurn(body: unknown): SatelliteTurn {
  if (
    !record(body) ||
    Object.keys(body).length !== 2 ||
    typeof body.sessionId !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      body.sessionId,
    )
  )
    throw new BadRequestException();
  if (body.reset === true) return { sessionId: body.sessionId, reset: true };
  if (
    typeof body.message !== 'string' ||
    !body.message.trim() ||
    body.message.length > 4096
  )
    throw new BadRequestException();
  return { sessionId: body.sessionId, message: body.message.trim() };
}

export { interpret, type Intent } from '@home-assist/contracts';

export interface NamedLight {
  id: string;
  name: string;
  aliases: string[];
}
function normalize(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/^the /, '')
    .replace(/ light$/, '')
    .trim();
}
export function resolveLight(
  lights: NamedLight[],
  target: string,
  previous?: string,
) {
  const key = normalize(target);
  if (!key) return;
  const matches = lights.filter((light) =>
    key === 'it'
      ? light.id === previous
      : [light.id, light.name, ...light.aliases].some(
          (label) => normalize(label) === key,
        ),
  );
  return matches.length === 1 ? matches[0] : undefined;
}
