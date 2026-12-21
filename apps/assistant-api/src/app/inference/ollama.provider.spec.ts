import { afterEach, describe, expect, it, vi } from 'vitest';
import { ollamaConfig } from './ollama.config';
import { OllamaProvider } from './ollama.provider';

const config = ollamaConfig({ OLLAMA_CHAT_MODEL: 'local:test' });
const local = { details: { format: 'gguf' }, capabilities: ['completion'] };
const chunk = (content: string, done = false) =>
  JSON.stringify({ message: { role: 'assistant', content }, done });
const signal = new AbortController().signal;
async function collect(provider: OllamaProvider) {
  const result = [];
  for await (const part of provider.chat('hello', signal)) result.push(part);
  return result;
}
function mockFetch() {
  const request = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', request);
  return request;
}
afterEach(() => vi.unstubAllGlobals());

describe('local inference', () => {
  it('keeps system instructions, chat history and the current user turn in distinct roles', async () => {
    const request = mockFetch()
      .mockResolvedValueOnce(Response.json(local))
      .mockResolvedValueOnce(
        new Response(chunk('ok') + '\n' + chunk('', true)),
      );
    const context = {
      system: 'Chat only',
      history: [
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'hi' },
      ],
    } as const;
    const stream = new OllamaProvider(config).chat('next', signal, context);
    expect((await stream.next()).value).toBe('ok');
    expect((await stream.next()).done).toBe(true);
    expect(JSON.parse(String(request.mock.calls[1][1]?.body)).messages).toEqual(
      [
        { role: 'system', content: context.system },
        ...context.history,
        { role: 'user', content: 'next' },
      ],
    );
  });
  it.each([
    { OLLAMA_BASE_URL: 'https://example.org' },
    { OLLAMA_BASE_URL: 'http://localhost:70000' },
    { OLLAMA_CHAT_MODEL: 'model:cloud' },
    { OLLAMA_CONCURRENCY: '0' },
    { OLLAMA_TIMEOUT_MS: 'NaN' },
  ])('rejects unsafe or invalid configuration %o', (env) => {
    expect(() => ollamaConfig(env)).toThrow();
  });
  it('remains disabled without a configured model', async () => {
    const request = mockFetch();
    const provider = new OllamaProvider(ollamaConfig({}));
    expect(await provider.health()).toBe('disabled');
    await expect(collect(provider)).rejects.toMatchObject({
      code: 'unavailable',
    });
    expect(request).not.toHaveBeenCalled();
  });
  it.each([
    { ...local, remote_model: 'remote' },
    { ...local, remote_host: 'remote' },
    { capabilities: ['embedding'] },
    {},
  ])('does not send prompts to unsupported or remote models', async (info) => {
    const request = mockFetch().mockResolvedValueOnce(Response.json(info));
    await expect(collect(new OllamaProvider(config))).rejects.toMatchObject({
      code: 'unavailable',
    });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('handles split UTF-8 and multiple messages in one read', async () => {
    const data = new TextEncoder().encode(
      chunk('hé') + '\n' + chunk('llo') + '\n' + chunk('', true),
    );
    const split = data.indexOf(195) + 1;
    const body = new ReadableStream({
      start(c) {
        c.enqueue(data.slice(0, split));
        c.enqueue(data.slice(split));
        c.close();
      },
    });
    const request = mockFetch()
      .mockResolvedValueOnce(Response.json(local))
      .mockResolvedValueOnce(new Response(body));
    expect(await collect(new OllamaProvider(config))).toEqual(['hé', 'llo']);
    expect(request.mock.calls[1][1]).toMatchObject({
      redirect: 'error',
      method: 'POST',
    });
  });
  it.each([
    'not json',
    '{}',
    chunk('partial'),
    chunk('', true),
    '{"error":"private"}',
    'x'.repeat(524289),
  ])('rejects malformed, oversized and incomplete replies %#', async (body) => {
    mockFetch()
      .mockResolvedValueOnce(Response.json(local))
      .mockResolvedValueOnce(new Response(body));
    await expect(collect(new OllamaProvider(config))).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });
  it('bounds concurrent calls and releases the slot on cancellation', async () => {
    const cancelled = vi.fn();
    const body = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode(chunk('a') + '\n'));
      },
      cancel: cancelled,
    });
    const request = mockFetch()
      .mockResolvedValueOnce(Response.json(local))
      .mockResolvedValueOnce(new Response(body));
    const provider = new OllamaProvider(config);
    const client = new AbortController();
    const stream = provider.chat('test', client.signal);
    expect((await stream.next()).value).toBe('a');
    await expect(collect(provider)).rejects.toMatchObject({ code: 'busy' });
    const pending = stream.next();
    client.abort();
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
    expect(cancelled).toHaveBeenCalledOnce();
    request
      .mockResolvedValueOnce(Response.json(local))
      .mockResolvedValueOnce(new Response(chunk('retry', true)));
    expect(await collect(provider)).toEqual(['retry']);
  });
  it('times out stalled inference', async () => {
    const deadline = new AbortController();
    const clock = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(deadline.signal);
    try {
      mockFetch()
        .mockResolvedValueOnce(Response.json(local))
        .mockImplementationOnce(async () => {
          deadline.abort();
          throw new Error('aborted');
        });
      await expect(collect(new OllamaProvider(config))).rejects.toMatchObject({
        code: 'timeout',
      });
    } finally {
      clock.mockRestore();
    }
  });
  it('handles an offline provider', async () => {
    mockFetch().mockRejectedValue(new Error('private details'));
    const provider = new OllamaProvider(config);
    expect(await provider.health()).toBe('unavailable');
    await expect(collect(provider)).rejects.toMatchObject({
      code: 'unavailable',
    });
  });
});
