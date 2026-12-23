import type { LightRead } from '../inference/language-model';
import type { NamedLight } from './satellite-intent';

export type SelectRead = (
  message: string,
  signal: AbortSignal,
) => Promise<LightRead | null>;

// Resolve an explicit local label before asking a model what to read. Never
// infer an entity from a previous turn, an ID, or the model's arguments.
export function readSubject(message: string, lights: readonly NamedLight[]) {
  const input = message
    .toLowerCase()
    .trim()
    .replace(/[?.!]$/, '')
    .replace(/\s+/g, ' ');
  if (
    input.length > 256 ||
    !/^(?:is|what|how|can you tell me|could you tell me)\b/.test(input) ||
    /\b(?:turn|switch|set|toggle|dim|brighten|change|activate|and|or|all|every|except)\b|[,;:\n]|light\./.test(
      input,
    )
  )
    return;
  const matches = lights.filter((light) =>
    [light.name, ...light.aliases]
      .flatMap((name) => [name, name + ' light'])
      .some((label) => {
        const name = label.toLowerCase().trim();
        if (!name || !(' ' + input + ' ').includes(' ' + name + ' '))
          return false;
        const rest = (' ' + input + ' ').replace(' ' + name + ' ', ' ').trim();
        return !/\b(?:lights?|dimmers?|lamps?)\b/.test(rest);
      }),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export async function chooseRead(
  select: SelectRead,
  message: string,
  authorized: () => Promise<boolean>,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (!(await authorized())) return null;
  signal.throwIfAborted();
  const choice = await select(message, signal);
  signal.throwIfAborted();
  if ((choice !== 'power' && choice !== 'brightness') || !(await authorized()))
    return null;
  signal.throwIfAborted();
  return choice;
}
