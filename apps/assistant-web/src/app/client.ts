import type { ChatEvent, DependencyHealth } from '@home-assist/contracts';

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
