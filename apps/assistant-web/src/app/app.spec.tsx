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
import { streamChat, lightTurn } from './client';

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
  it('displays and filters 60 readings locally without sending another turn', async () => {
    const lights = Array.from({ length: 60 }, (_, i) => ({
      name: 'Dimmer ' + (i + 1),
      ...(i % 2 ? { state: 'off' } : { state: 'on', percent: 50 }),
    }));
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/lights'
          ? { kind: 'lights.list', lights, text: 'fallback' }
          : status,
      ),
    );
    view('/satellite');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'List lights' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText('Dimmer 1')).toBeTruthy();
    expect(screen.queryByText('fallback')).toBeNull();
    expect(screen.getAllByText('50%')).toHaveLength(30);
    expect(screen.getByText('Dimmer 60')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Find a light'), {
      target: { value: 'dimmer 60' },
    });
    expect(screen.getByText('Dimmer 60')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Filter by power'), {
      target: { value: 'on' },
    });
    expect(screen.getByText('No matching lights')).toBeTruthy();
    expect(
      request.mock.calls.filter(([url]) => url === '/api/browser/lights'),
    ).toHaveLength(1);
  });

  it('routes a dimmer command only to the light endpoint and renders the verified result', async () => {
    request.mockImplementation(async (url) =>
      url === '/api/browser/lights'
        ? Response.json({
            kind: 'action',
            outcome: 'verified',
            text: 'Desk is set to 50%. Verified.',
          })
        : Response.json(status),
    );
    view('/satellite');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'Dim the desk light to 50%' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(
      await screen.findByText('Desk is set to 50%. Verified.'),
    ).toBeTruthy();
    expect(
      request.mock.calls.filter(([url]) => url === '/api/browser/lights'),
    ).toHaveLength(1);
    expect(
      request.mock.calls.some(([url]) => url === '/api/inference/chat'),
    ).toBe(false);
  });
  it.each(['unknown', 'executed', 'not_executed', undefined])(
    'does not report success or retry an unverified command (%s)',
    async (outcome) => {
      request.mockResolvedValueOnce(
        Response.json({
          kind: 'action',
          outcome,
          observed: { state: 'on', brightness: 85 },
          text: 'Success!',
        }),
      );
      const answer = await lightTurn(
        'Turn it off',
        crypto.randomUUID(),
        new AbortController().signal,
      );
      expect(answer).not.toContain('Success!');
      if (outcome === 'executed' || outcome === 'unknown')
        expect(answer).toContain('last reported on at 33%');
      expect(request).toHaveBeenCalledTimes(1);
    },
  );
  it('keeps the light reference until New chat and never sends household turns to inference', async () => {
    const ids: string[] = [];
    request.mockImplementation(async (url, options) => {
      if (url !== '/api/browser/lights') return Response.json(status);
      const { sessionId } = JSON.parse(String(options?.body));
      ids.push(sessionId);
      return Response.json({
        kind: 'lights.list',
        text: 'Desk is on at 50%.',
      });
    });
    view('/satellite');
    async function ask(message: string) {
      fireEvent.change(screen.getByLabelText('Message'), {
        target: { value: message },
      });
      fireEvent.click(screen.getByLabelText('Send message'));
      await waitFor(() => expect(screen.queryByText('Stop')).toBeNull());
    }
    await ask('List lights');
    expect(await screen.findByText('Desk is on at 50%.')).toBeTruthy();
    await ask('How bright is it?');
    await ask('Get dimmer percentage');
    await ask('What percentage is it set to?');
    await ask('What is the brightness of the desk light?');
    await ask('Is it on?');
    fireEvent.click(screen.getByText('New chat'));
    await ask('What lights do I have?');
    expect(ids).toHaveLength(7);
    expect(ids[0]).toEqual(ids[1]);
    expect(ids[0]).not.toEqual(ids[6]);
    expect(
      request.mock.calls.some(([url]) => url === '/api/inference/chat'),
    ).toBe(false);
  });
  it('reports unavailable light access without asking the language model', async () => {
    request.mockImplementation(async (url) =>
      url === '/api/browser/lights'
        ? new Response(null, { status: 503 })
        : Response.json(status),
    );
    view('/assistant');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'List lights' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText(/Light status unavailable/)).toBeTruthy();
    expect(
      request.mock.calls.some(([url]) => url === '/api/inference/chat'),
    ).toBe(false);
  });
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
