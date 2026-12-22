import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, it, vi, expect } from 'vitest';
import App from './app';
import { streamChat } from './client';

const status = { inference: 'ready', recognition: 'ready', synthesis: 'busy' };
const request = vi.fn<typeof fetch>();
function view(path = '/') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
beforeEach(() => {
  request.mockReset().mockImplementation(async () => Response.json(status));
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
describe('browser assistant', () => {
  it('loads status, recovers from failure and never sends browser credentials in the request headers', async () => {
    request.mockRejectedValueOnce(Error('private'));
    view();
    expect(await screen.findByText('API offline')).toBeTruthy();
    fireEvent.click(screen.getByText('Retry now'));
    expect(await screen.findByText('API connected')).toBeTruthy();
    expect(screen.getByText('busy')).toBeTruthy();
    expect(request.mock.calls.every(([, init]) => !init?.headers)).toBe(true);
  });
  it('distinguishes an installed model from one loaded for inference', async () => {
    request.mockResolvedValueOnce(
      Response.json({ ...status, inferenceReadiness: 'cold' }),
    );
    view('/admin/diagnostics');
    expect(await screen.findByText('Model available')).toBeTruthy();
    expect(screen.getByText('cold')).toBeTruthy();
    request.mockResolvedValueOnce(
      Response.json({ ...status, inferenceReadiness: 'warming' }),
    );
    fireEvent.click(screen.getByText('Check now'));
    expect(await screen.findByText('warming')).toBeTruthy();
  });
  it('streams across navigation and cancels without replaying the prompt', async () => {
    let stopped = false;
    request.mockImplementation(async (url, init) => {
      if (url !== '/api/inference/chat') return Response.json(status);
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(
                '{"type":"delta","text":"Partial reply"}\n',
              ),
            );
            init?.signal?.addEventListener('abort', () => {
              stopped = true;
              controller.error(new Error('interrupted'));
            });
          },
        }),
        { headers: { 'Content-Type': 'application/x-ndjson' } },
      );
    });
    view();
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'hello' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText('Partial reply')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('link', { name: 'Assistant' }));
    fireEvent.click(screen.getByText('Stop'));
    await waitFor(() => expect(stopped).toBe(true));
    expect(await screen.findByText(/Response stopped/)).toBeTruthy();
    expect(
      request.mock.calls.filter(([url]) => url === '/api/inference/chat'),
    ).toHaveLength(1);
  });
  it('decodes split multibyte text and complete NDJSON events', async () => {
    const data = new TextEncoder().encode(
      '{"type":"delta","text":"café"}\n{"type":"done"}\n',
    );
    request.mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(out) {
            for (const byte of data) out.enqueue(Uint8Array.of(byte));
            out.close();
          },
        }),
        { headers: { 'Content-Type': 'application/x-ndjson' } },
      ),
    );
    const update = vi.fn();
    await streamChat('hello', new AbortController().signal, update);
    expect(update).toHaveBeenCalledWith('café');
  });
  it.each([
    'bad\n',
    '{"type":"delta","text":"draft"}\n',
    '{"type":"delta","text":4}\n',
    '{"type":"error","error":"secret"}\n',
    '{"type":"done"}\n',
  ])('rejects incomplete or invalid replies %#', async (data) => {
    request.mockResolvedValueOnce(
      new Response(data, {
        headers: { 'Content-Type': 'application/x-ndjson' },
      }),
    );
    await expect(
      streamChat('hello', new AbortController().signal, vi.fn()),
    ).rejects.toThrow();
  });
});
