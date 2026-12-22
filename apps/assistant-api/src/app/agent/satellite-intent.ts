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

export type Intent =
  | { kind: 'list' | 'chat' | 'clarify' }
  | { kind: 'state'; target: string }
  | { kind: 'level'; target: string | undefined }
  | { kind: 'power'; target: string; on: boolean }
  | { kind: 'brightness'; target: string; percent: number };

export function interpret(raw: string): Intent {
  const message = raw
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[?.!]$/, '')
    .trim();
  if (
    /^(?:list (?:my |the |approved )?lights|what lights (?:do i have|are available)|show (?:me )?(?:my |the )?lights)$/.test(
      message,
    )
  )
    return { kind: 'list' };
  const levelQuery =
    /^(?:(?:what is|what's|get|show(?: me)?) )?(?:the |its )?(?:current )?(?:brightness|dimmer)(?: level| percentage)?(?: (?:of|for|on) (.+))?$/.exec(
      message,
    );
  if (levelQuery)
    return {
      kind: 'level',
      target: levelQuery[1] ?? (message.includes('its ') ? 'it' : undefined),
    };
  const named =
    /^(?:how bright is (.+)|what (?:percentage|percent|brightness|level) is (.+?) (?:set to|at)|(?:what is|what's|get) (.+?)(?:'s)? (?:dimmer percentage|brightness|dimmer level))$/.exec(
      message,
    );
  if (named) return { kind: 'level', target: named[1] ?? named[2] ?? named[3] };
  const status =
    /^(?:is (.+) (?:on|off)|(?:status of|what is the state of) (.+))$/.exec(
      message,
    );
  if (status) return { kind: 'state', target: status[1] ?? status[2] };
  const power = /^turn (?:(on|off) (.+)|(.+) (on|off))$/.exec(message);
  if (power)
    return {
      kind: 'power',
      target: power[2] ?? power[3],
      on: (power[1] ?? power[4]) === 'on',
    };
  const level = /^(?:dim|set) (.+) to ([1-9]\d?|100)\s*(?:%|percent)$/.exec(
    message,
  );
  if (level)
    return { kind: 'brightness', target: level[1], percent: Number(level[2]) };
  if (
    /^(?:turn|set|dim|activate|switch|toggle|list)\b|\blights?\b|\blight\./.test(
      message,
    )
  )
    return { kind: 'clarify' };
  return { kind: 'chat' };
}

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
