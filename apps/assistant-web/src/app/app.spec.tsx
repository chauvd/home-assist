import { spokenText, voiceRequest } from './voice';
import * as audio from './voice-audio';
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
import { streamChat, lightTurn, routeMessage } from './client';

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
  vi.restoreAllMocks();
});
describe('browser assistant', () => {
  it('routes a custom command with its host revision and picks up alias removal', async () => {
    const revision = crypto.randomUUID();
    const message = 'Illuminate the desk light';
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/phrases')
        return Response.json({
          revision,
          phrases: [{ id: 'lights.on', template: 'illuminate {entity}' }],
        });
      if (url === '/api/browser/lights')
        return Response.json({
          kind: 'action',
          outcome: 'verified',
          text: 'Desk is on. Verified.',
        });
      return Response.json(status);
    });
    view('/assistant');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: message },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText('Desk is on. Verified.')).toBeTruthy();
    const calls = request.mock.calls.filter(
      ([url]) => url === '/api/browser/lights',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][1]?.headers).toMatchObject({
      'X-Phrase-Revision': revision,
    });
    expect(JSON.parse(String(calls[0][1]?.body)).message).toBe(message);
    expect(
      request.mock.calls.some(([url]) => url === '/api/inference/chat'),
    ).toBe(false);
    request.mockResolvedValueOnce(
      Response.json({ revision: crypto.randomUUID(), phrases: [] }),
    );
    expect(
      (await routeMessage(message, new AbortController().signal)).intent.kind,
    ).toBe('clarify');
  });
  it('keeps ordinary chat available when the phrase host is offline', async () => {
    request.mockRejectedValueOnce(Error('offline'));
    expect(
      await routeMessage('Why is the sky blue?', new AbortController().signal),
    ).toEqual({ intent: { kind: 'chat' } });
  });

  it('ends only after sustained input followed by a full pause', () => {
    const pause = audio.pauseDetector();
    for (let i = 0; i < 80; i++) expect(pause(0)).toBe(false);
    expect(pause(0.4)).toBe(false);
    for (let i = 0; i < 30; i++) expect(pause(0)).toBe(false);
    for (let i = 0; i < 5; i++) expect(pause(0.2)).toBe(false);
    for (let i = 0; i < 24; i++) expect(pause(0)).toBe(false);
    expect(pause(0.3)).toBe(false);
    for (let i = 0; i < 24; i++) expect(pause(0)).toBe(false);
    expect(pause(0)).toBe(true);
  });
  it('uses local inference only at 250 characters and keeps summary text out of tools', async () => {
    const signal = new AbortController().signal;
    expect(await spokenText('a'.repeat(249), signal)).toBe('a'.repeat(249));
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce(
      new Response('{"type":"delta","text":"Turn it on."}\n{"type":"done"}\n', {
        headers: { 'Content-Type': 'application/x-ndjson' },
      }),
    );
    expect(await spokenText('b'.repeat(250), signal)).toBe('Turn it on.');
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      '/api/inference/chat',
    ]);
  });
  it.each([
    "Let's light.  ",
    'Last Lights',
    'List, likes.',
    'Showlights.',
    'And show all lights.',
    'List of lights.',
    'Show all light.',
    'To all lights.',
    'List all lights.',
  ])(
    'routes spoken %s through one inventory read with text-only replies',
    async (transcript) => {
      vi.spyOn(audio, 'captureVoice').mockResolvedValue(new ArrayBuffer(46));
      request.mockImplementation(async (url) => {
        if (url === '/api/browser/session')
          return Response.json({ speech: true });
        if (url === '/api/speech/transcribe')
          return Response.json({ text: transcript });
        if (url === '/api/browser/lights')
          return Response.json({ kind: 'lights.list', text: 'Desk is off.' });
        return Response.json(status);
      });
      view('/satellite');
      fireEvent.click(await screen.findByLabelText('Spoken replies'));
      fireEvent.click(screen.getByText('Talk'));
      expect(await screen.findByText('Desk is off.')).toBeTruthy();
      const call = request.mock.calls.find(
        ([url]) => url === '/api/browser/lights',
      );
      expect(JSON.parse(String(call?.[1]?.body)).message).toBe(
        transcript === 'List all lights.' ? transcript : 'List lights',
      );
      if (transcript !== 'List all lights.')
        expect(screen.getByText(/Heard/)).toBeTruthy();
      expect(
        request.mock.calls.filter(([url]) => url === '/api/browser/lights'),
      ).toHaveLength(1);
      expect(
        request.mock.calls.some(
          ([url]) =>
            url === '/api/inference/chat' || url === '/api/speech/synthesize',
        ),
      ).toBe(false);
      localStorage.removeItem('spokenReplies');
    },
  );

  it.each([
    'List flights.',
    "Let's light the stove.",
    'Last lights off',
    'Turn off the desk light',
    'Showlights and dim it',
  ])('does not rewrite %s', (text) => {
    expect(voiceRequest(text)).toBe(text);
  });
  it('mutes a pending microphone request and blocks further capture until unmuted', async () => {
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/session'
          ? { status: 'paired', speech: true }
          : status,
      ),
    );
    const capture = vi
      .spyOn(audio, 'captureVoice')
      .mockImplementation(
        (_, signal) =>
          new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(Error())),
          ),
      );
    view('/satellite');
    fireEvent.click(await screen.findByText('Talk'));
    fireEvent.click(screen.getByLabelText('Mute microphone'));
    expect(capture.mock.calls[0][1].aborted).toBe(true);
    fireEvent.click(await screen.findByText('Talk'));
    expect(capture).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Mute microphone'));
    expect(
      request.mock.calls.some(([url]) => url === '/api/speech/transcribe'),
    ).toBe(false);
  });
  it('sends a completed transcript exactly once through the existing light route', async () => {
    const wave = audio.encodeVoice(new Float32Array(1600));
    vi.spyOn(audio, 'captureVoice').mockResolvedValue(wave);
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ status: 'paired', speech: true });
      if (url === '/api/speech/transcribe')
        return Response.json({ text: 'Turn on the desk light.' });
      if (url === '/api/browser/lights')
        return Response.json({
          kind: 'action',
          outcome: 'verified',
          text: 'Desk is on. Verified.',
        });
      return Response.json(status);
    });
    view('/satellite');
    fireEvent.click(await screen.findByText('Talk'));

    expect(await screen.findByText('Desk is on. Verified.')).toBeTruthy();
    const turns = request.mock.calls.filter(
      ([url]) => url === '/api/browser/lights',
    );
    expect(turns).toHaveLength(1);
    expect(JSON.parse(String(turns[0][1]?.body)).message).toBe(
      'Turn on the desk light.',
    );
    expect(
      request.mock.calls.some(([url]) => url === '/api/inference/chat'),
    ).toBe(false);
  });
  it.each([403, 503])(
    'fails closed when a spoken lighting request returns %i',
    async (statusCode) => {
      vi.spyOn(audio, 'captureVoice').mockResolvedValue(new ArrayBuffer(46));
      request.mockImplementation(async (url) => {
        if (url === '/api/browser/session')
          return Response.json({ status: 'paired', speech: true });
        if (url === '/api/speech/transcribe')
          return Response.json({
            text: 'Turn on the hall light and dim it to fifty percent.',
          });
        if (url === '/api/browser/lights')
          return new Response(null, { status: statusCode });
        return Response.json(status);
      });
      view('/satellite');
      fireEvent.click(await screen.findByText('Talk'));
      expect(
        await screen.findByText(
          statusCode === 403 ? /Permission denied/ : /outcome unknown/,
        ),
      ).toBeTruthy();
      expect(
        request.mock.calls.filter(([url]) => url === '/api/browser/lights'),
      ).toHaveLength(1);
      expect(
        request.mock.calls.some(
          ([url]) =>
            url === '/api/inference/chat' || url === '/api/speech/synthesize',
        ),
      ).toBe(false);
    },
  );
  it('never submits or speaks a rejected language mismatch', async () => {
    vi.spyOn(audio, 'captureVoice').mockResolvedValue(new ArrayBuffer(46));
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ speech: true });
      if (url === '/api/speech/transcribe')
        return Response.json({ error: 'language_mismatch' }, { status: 422 });
      return Response.json(status);
    });
    view('/satellite');
    fireEvent.click(await screen.findByText('Talk'));
    expect(
      await screen.findByText(/outside the configured language/),
    ).toBeTruthy();
    expect(
      request.mock.calls.some(([url]) =>
        [
          '/api/browser/lights',
          '/api/inference/chat',
          '/api/speech/synthesize',
        ].includes(String(url)),
      ),
    ).toBe(false);
  });
  it('discards late transcripts after cancellation', async () => {
    vi.spyOn(audio, 'captureVoice').mockResolvedValue(new ArrayBuffer(46));
    let complete: (value: Response) => void = () => undefined;
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ speech: true });
      if (url === '/api/speech/transcribe')
        return new Promise((resolve) => {
          complete = resolve;
        });
      return Response.json(status);
    });
    view('/assistant');
    fireEvent.click(await screen.findByText('Talk'));
    await screen.findByText('Transcribing');
    fireEvent.click(screen.getByText('Cancel'));
    complete(Response.json({ text: 'Turn it on' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(
      request.mock.calls.some(
        ([url]) =>
          url === '/api/browser/lights' || url === '/api/inference/chat',
      ),
    ).toBe(false);
  });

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
