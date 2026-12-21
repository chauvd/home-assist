import { InferenceError } from './language-model';

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function* readLines(
  response: Response,
  maxBytes: number,
  signal: AbortSignal,
) {
  if (!response.body) throw new InferenceError('invalid_response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      maxBytes -= value.byteLength;
      if (maxBytes < 0) throw new InferenceError('invalid_response');
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        signal.throwIfAborted();
        if (line.trim()) yield line;
      }
    }
    pending += decoder.decode();
    if (pending.trim()) yield pending;
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel();
    reader.releaseLock();
  }
}

export function parseRecord(line: string) {
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    throw new InferenceError('invalid_response');
  }
  if (!record(data) || 'error' in data)
    throw new InferenceError('invalid_response');
  return data;
}

export async function* readChat(response: Response, signal: AbortSignal) {
  let received = false;
  for await (const line of readLines(response, 512 * 1024, signal)) {
    const { message, done, done_reason } = parseRecord(line);
    if (
      !record(message) ||
      message.role !== 'assistant' ||
      typeof message.content !== 'string' ||
      typeof done !== 'boolean' ||
      'tool_calls' in message
    )
      throw new InferenceError('invalid_response');
    if (message.content) {
      if (message.content.trim()) received = true;
      yield message.content;
    }
    if (done) {
      if (!received || done_reason === 'length')
        throw new InferenceError('invalid_response');
      return;
    }
  }
  throw new InferenceError('invalid_response');
}
