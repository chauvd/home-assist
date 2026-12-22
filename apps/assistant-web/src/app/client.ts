import type {
  ChatEvent,
  DependencyHealth,
  LightSummary,
} from '@home-assist/contracts';

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export async function dependencies(
  signal: AbortSignal,
): Promise<DependencyHealth> {
  const response = await fetch('/api/health/dependencies', {
    signal,
    cache: 'no-store',
    redirect: 'error',
  });
  if (response.status === 401)
    window.dispatchEvent(new Event('assistant:unpaired'));
  if (!response.ok) throw Error();
  const body: unknown = await response.json();
  if (!record(body)) throw Error();
  function status(value: unknown) {
    if (
      value === 'ready' ||
      value === 'disabled' ||
      value === 'busy' ||
      value === 'unavailable'
    )
      return value;
    throw Error();
  }
  const inference = status(body.inference);
  if (inference === 'busy') throw Error();
  const readiness = body.inferenceReadiness ?? 'unknown';
  if (
    readiness !== 'ready' &&
    readiness !== 'cold' &&
    readiness !== 'warming' &&
    readiness !== 'unknown' &&
    readiness !== 'disabled' &&
    readiness !== 'unavailable'
  )
    throw Error();
  return {
    inference,
    inferenceReadiness: readiness,
    recognition: status(body.recognition),
    synthesis: status(body.synthesis),
  };
}

export class ChatFailure extends Error {}

// Select the transport only. The API independently checks the session,
// resolves the target and enforces separate write permissions.
export function lightPrompt(message: string) {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]$/, '')
    .trim();
  if (
    /^(?:how bright is |what (?:percentage|percent|brightness|level) is .+ (?:set to|at)$|(?:(?:what is|what's|get|show(?: me)?) )?(?:the |its )?(?:current )?(?:brightness|dimmer)(?: level| percentage)?(?: (?:of|for|on) .+)?$|(?:what is|what's|get) .+ (?:dimmer percentage|brightness|dimmer level)$)/.test(
      text,
    )
  )
    return true;
  return /^(?:list (?:my |the |approved )?lights|what lights (?:do i have|are available)|show (?:me )?(?:my |the )?lights|is .+ (?:on|off)|(?:status of|what is the state of) .+|(?:turn|dim|set|toggle|switch) .+)$/.test(
    text,
  );
}

export function lightCommand(message: string) {
  return /^(?:turn|dim|set|toggle|switch)\s/i.test(message.trim());
}

function lastReading(value: unknown): string {
  if (!record(value) || (value.state !== 'on' && value.state !== 'off'))
    return '';
  const level = value.brightness;
  const percent =
    value.state === 'on' &&
    typeof level === 'number' &&
    Number.isInteger(level) &&
    level >= 0 &&
    level <= 255
      ? ' at ' + Math.round((level * 100) / 255) + '%'
      : '';
  return ' Home Assistant last reported ' + value.state + percent + '.';
}
function validLight(value: unknown): value is LightSummary {
  return (
    record(value) &&
    typeof value.name === 'string' &&
    !!value.name.trim() &&
    value.name.length <= 255 &&
    !/\p{Cc}/u.test(value.name) &&
    (value.state === 'on' || value.state === 'off') &&
    (value.percent === undefined ||
      (value.state === 'on' &&
        typeof value.percent === 'number' &&
        Number.isInteger(value.percent) &&
        value.percent >= 0 &&
        value.percent <= 100))
  );
}
export async function lightTurn(
  message: string,
  sessionId: string,
  signal: AbortSignal,
) {
  const unavailable = lightCommand(message)
    ? 'Command outcome unknown. Check the light before trying again.'
    : 'Light status unavailable. Check that the workstation API is running.';
  const response = await fetch('/api/browser/lights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, sessionId }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
    redirect: 'error',
  }).catch(() => null);
  if (!response) throw new ChatFailure(unavailable);
  if (response.status === 401) {
    window.dispatchEvent(new Event('assistant:unpaired'));
    throw new ChatFailure('Pair this browser to use lights.');
  }
  if (response.status === 403)
    throw new ChatFailure(
      'Permission denied. Check the browser grant and approved light.',
    );
  if (
    !response.ok ||
    !response.headers.get('content-type')?.startsWith('application/json')
  )
    throw new ChatFailure(unavailable);
  const data: unknown = await response.json().catch(() => null);
  if (record(data) && data.kind === 'action') {
    if (!lightCommand(message)) throw new ChatFailure(unavailable);
    switch (data.outcome) {
      case 'verified':
        break;
      case 'executed':
        return (
          'Command sent, but the new state could not be verified.' +
          lastReading(data.observed)
        );
      case 'not_executed':
        return 'The command was not executed.';
      case 'unknown':
        return (
          'The command outcome is unknown. Check the light before trying again.' +
          lastReading(data.observed)
        );
      default:
        return 'The command outcome is unknown. Check the light before trying again.';
    }
  }
  if (
    !record(data) ||
    typeof data.kind !== 'string' ||
    ![
      'lights.list',
      'lights.state',
      'clarify',
      'unavailable',
      'action',
    ].includes(data.kind) ||
    typeof data.text !== 'string' ||
    !data.text.trim() ||
    data.text.length > (data.kind === 'lights.list' ? 73728 : 4096)
  )
    throw new ChatFailure(unavailable);
  if (data.kind === 'lights.list' && data.lights !== undefined) {
    if (
      !Array.isArray(data.lights) ||
      !data.lights.length ||
      data.lights.length > 256 ||
      !data.lights.every(validLight)
    )
      throw new ChatFailure(unavailable);
    return { lights: data.lights, reply: data.text };
  }
  return data.text;
}
function event(line: string): ChatEvent {
  const data: unknown = JSON.parse(line);
  if (record(data)) {
    if (data.type === 'done') return { type: 'done' };
    if (data.type === 'error' && typeof data.error === 'string')
      return { type: 'error', error: data.error };
    if (data.type === 'delta' && typeof data.text === 'string')
      return { type: 'delta', text: data.text };
  }
  throw new ChatFailure('The assistant returned an invalid response.');
}

export async function streamChat(
  message: string,
  signal: AbortSignal,
  onText: (text: string) => void,
) {
  const response = await fetch('/api/inference/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, stream: true }),
    signal,
    redirect: 'error',
  });
  if (response.status === 401)
    window.dispatchEvent(new Event('assistant:unpaired'));
  if (
    !response.ok ||
    !response.body ||
    response.headers.get('content-type')?.split(';')[0] !==
      'application/x-ndjson'
  ) {
    await response.body?.cancel();
    throw new ChatFailure(
      response.status === 429
        ? 'The model is busy. Try again shortly.'
        : response.status === 504
          ? 'The model timed out. Try a shorter question.'
          : 'Chat is unavailable. Check the local model in Diagnostics.',
    );
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '',
    text = '',
    bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done)
        throw new ChatFailure('The stream ended before the reply finished.');
      bytes += value.length;
      if (bytes > 1024 * 1024)
        throw new ChatFailure('The reply exceeded the display limit.');
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const part = event(line);
        if (part.type === 'error')
          throw new ChatFailure(
            'The assistant stopped before finishing its reply.',
          );
        if (part.type === 'done') {
          if (!text.trim())
            throw new ChatFailure('The assistant returned an empty reply.');
          return;
        }
        text += part.text;
        if (text.length > 32768)
          throw new ChatFailure('The reply exceeded the display limit.');
        onText(text);
      }
    }
  } finally {
    await reader.cancel();
  }
}
