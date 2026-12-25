import { spokenText, voiceRequest } from './voice';
import * as wake from './wake-listener';
import * as audio from './voice-audio';
import {
  act,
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
function mockWakeTurn(audio = new ArrayBuffer(46)) {
  let submit: () => void = () => {
    throw Error('Missing wake turn');
  };
  const clip = new Promise<ArrayBuffer>((resolve) => {
    submit = () => resolve(audio);
  });
  vi.spyOn(wake, 'listenForWake')
    .mockReturnValueOnce(clip)
    .mockReturnValue(new Promise(() => undefined));
  return async () => {
    await screen.findByLabelText('Stop listening');
    submit();
  };
}
function view(path = '/', reactStrictMode = false) {
  render(
    <MemoryRouter
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      initialEntries={[path]}
    >
      <App />
    </MemoryRouter>,
    { reactStrictMode },
  );
}
beforeEach(() => {
  request.mockReset().mockImplementation(async () => Response.json(status));
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  cleanup();
  localStorage.removeItem('microphoneMuted');
  localStorage.removeItem('spokenReplies');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('browser assistant', () => {
  it('reviews saved data only on demand and keeps memory separate from history', async () => {
    const id = crypto.randomUUID(),
      date = new Date().toISOString();
    let notes: object[] = [];
    let tracing = false;
    request.mockImplementation(async (url, init) => {
      if (url !== '/api/browser/profile') return Response.json(status);
      const input = JSON.parse(String(init?.body));
      if (input.action === 'startTracing') tracing = true;
      if (input.action === 'stopTracing') tracing = false;
      if (input.action === 'remember')
        notes = [
          {
            id,
            message: input.value,
            reply: null,
            created: date,
            expires: date,
          },
        ];
      if (input.action === 'forget' && input.id === id) notes = [];
      return Response.json({
        order: 'name',
        memory: notes,
        events: tracing
          ? [
              {
                kind: 'consent',
                turnId: null,
                created: date,
                expires: date,
                details: {},
              },
            ]
          : [],
        history: [
          {
            id,
            message: 'Earlier question',
            reply: 'Earlier answer',
            created: date,
            expires: date,
          },
        ],
      });
    });
    view('/settings');
    const review = await screen.findByText('Review my data');
    expect(screen.queryByText('Earlier answer')).toBeNull();
    fireEvent.click(review);
    expect(await screen.findByText('Earlier answer')).toBeTruthy();
    fireEvent.click(screen.getByText('Activity and troubleshooting'));
    fireEvent.click(screen.getByText('Enable troubleshooting for 7 days'));
    fireEvent.click(
      await screen.findByText('Stop and delete troubleshooting data'),
    );
    expect(
      await screen.findByText('Enable troubleshooting for 7 days'),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New memory'), {
      target: { value: 'I prefer tea' },
    });
    fireEvent.click(screen.getByText('Remember'));
    expect(await screen.findByText('I prefer tea')).toBeTruthy();
    fireEvent.click(screen.getByText('Forget'));
    await waitFor(() => expect(screen.queryByText('I prefer tea')).toBeNull());
    expect(screen.getByText('Earlier answer')).toBeTruthy();
  });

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
    for (let i = 0; i < 49; i++) expect(pause(0)).toBe(false);
    expect(pause(0.3)).toBe(false);
    for (let i = 0; i < 49; i++) expect(pause(0)).toBe(false);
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
      const activate = mockWakeTurn();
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
      fireEvent.click(await screen.findByLabelText('Mute all sounds'));
      await activate();
      expect(await screen.findByText('Desk is off.')).toBeTruthy();
      const recording = request.mock.calls.find(
        ([url]) => url === '/api/browser/recording',
      );
      const call = request.mock.calls.find(
        ([url]) => url === '/api/browser/lights',
      );
      const exchange = JSON.parse(String(call?.[1]?.body)).exchange;
      expect(exchange.transcript).toBe(transcript.trim());
      expect(new Headers(recording?.[1]?.headers).get('X-Turn-Id')).toBe(
        exchange.id,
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

  it('rates the last turn from speech without inference and lets a click override it', async () => {
    mockWakeTurn();
    request.mockImplementation(async (url, options) => {
      if (url === '/api/browser/session')
        return Response.json({ speech: true });
      if (url === '/api/browser/lights')
        return Response.json({ kind: 'lights.list', text: 'Desk is on.' });
      if (url === '/api/speech/transcribe')
        return Response.json({ text: 'Thank you!' });
      if (url === '/api/browser/feedback') {
        const value = JSON.parse(String(options?.body));
        return Response.json({
          feedback: value.reaction ? 'up' : value.feedback,
        });
      }
      return Response.json(status);
    });
    view('/satellite');
    fireEvent.click(await screen.findByLabelText('Mute all sounds'));
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'List lights' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    await screen.findByText('Desk is on.');
    const submit = mockWakeTurn();
    fireEvent.click(screen.getByLabelText('Stop listening'));
    fireEvent.click(screen.getByLabelText('Resume listening'));
    await submit();
    expect(await screen.findByText('Thank you!')).toBeTruthy();
    expect(screen.getByLabelText('Helpful').getAttribute('aria-pressed')).toBe(
      'true',
    );
    await waitFor(() =>
      expect(
        screen.getByLabelText('Not helpful').hasAttribute('disabled'),
      ).toBe(false),
    );
    fireEvent.click(screen.getByLabelText('Not helpful'));
    expect(
      screen.getByLabelText('Not helpful').getAttribute('aria-pressed'),
    ).toBe('true');
    const votes = request.mock.calls
      .filter(([url]) => url === '/api/browser/feedback')
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(votes).toEqual([
      { id: expect.any(String), reaction: 'Thank you!' },
      { id: votes[0].id, feedback: 'down' },
    ]);
    expect(
      request.mock.calls.some(
        ([url]) =>
          url === '/api/inference/chat' ||
          url === '/api/speech/synthesize' ||
          url === '/api/browser/recording',
      ),
    ).toBe(false);
    localStorage.removeItem('spokenReplies');
  });
  it('asks for the rest of a spoken list request without guessing a target', async () => {
    const activate = mockWakeTurn();
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ speech: true });
      if (url === '/api/speech/transcribe')
        return Response.json({ text: 'List.' });
      return Response.json(status);
    });
    view('/satellite');
    await activate();
    expect(await screen.findByText(/I only heard/)).toBeTruthy();
    expect(
      request.mock.calls.some(
        ([url]) =>
          url === '/api/browser/lights' || url === '/api/inference/chat',
      ),
    ).toBe(false);
  });

  it.each([
    'List flights.',
    'This flights.',
    'List likes.',
    "Let's light the stove.",
    'Last lights off',
    'Turn off the desk light',
    'Showlights and dim it',
  ])('does not rewrite %s', (text) => {
    expect(voiceRequest(text)).toBe(text);
  });
  it('stops a pending microphone request and blocks capture until resumed', async () => {
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/session'
          ? { status: 'paired', speech: true }
          : status,
      ),
    );
    const capture = vi
      .spyOn(wake, 'listenForWake')
      .mockImplementation(
        (_, __, signal) =>
          new Promise((_, reject) =>
            signal.addEventListener('abort', () => reject(Error())),
          ),
      );
    view('/satellite');
    fireEvent.click(await screen.findByLabelText('Stop listening'));
    expect(capture.mock.calls[0][2].aborted).toBe(true);
    expect(capture).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText('Resume listening'));
    expect(
      request.mock.calls.some(([url]) => url === '/api/speech/transcribe'),
    ).toBe(false);
  });
  it.each(['stop', 'hide'])(
    'discards late wake turns after %s',
    async (action) => {
      request.mockImplementation(async (url) =>
        Response.json(
          url === '/api/browser/session'
            ? { status: 'paired', speech: true }
            : status,
        ),
      );
      let resolveClip: (clip: ArrayBuffer) => void = () => {
        throw Error();
      };
      const pending = new Promise<ArrayBuffer>((resolve) => {
        resolveClip = resolve;
      });
      const listen = vi.spyOn(wake, 'listenForWake').mockReturnValue(pending);
      view('/satellite');
      expect(await screen.findByText('Hey Jarvis')).toBeTruthy();

      await waitFor(() => expect(listen).toHaveBeenCalledTimes(1));
      if (action === 'stop')
        fireEvent.click(screen.getByLabelText('Stop listening'));
      else fireEvent(window, new Event('pagehide'));
      expect(listen.mock.calls[0][2].aborted).toBe(true);
      const clip = new Uint8Array([1, 2]);
      resolveClip(clip.buffer);
      await waitFor(() => expect(clip[0]).toBe(0));
      expect(listen).toHaveBeenCalledTimes(1);
      expect(
        request.mock.calls.some(([url]) => url === '/api/speech/transcribe'),
      ).toBe(false);
    },
  );
  it('silences wake cues without restarting detection and restores sound on demand', async () => {
    request.mockImplementation(async (url) =>
      Response.json(url === '/api/browser/session' ? { speech: true } : status),
    );
    const listen = vi
      .spyOn(wake, 'listenForWake')
      .mockReturnValue(new Promise(() => undefined));
    view('/satellite');
    await screen.findByLabelText('Stop listening');
    const [, , mic, , currentSound] = listen.mock.calls[0];
    const first = currentSound();
    expect(first?.aborted).toBe(false);
    expect(screen.getByLabelText('Mute all sounds').title).toContain(
      'Sound on',
    );
    fireEvent.click(screen.getByLabelText('Mute all sounds'));
    expect(first?.aborted).toBe(true);
    expect(screen.getByLabelText('Unmute all sounds').title).toContain(
      'Sound muted',
    );
    expect(currentSound()).toBeNull();
    expect(screen.getByText(/the violet microphone/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Unmute all sounds'));
    expect(currentSound()?.aborted).toBe(false);
    expect(mic.aborted).toBe(false);
    expect(listen).toHaveBeenCalledTimes(1);
  });
  it('honors saved sound mute for the speaker test', async () => {
    localStorage.setItem('spokenReplies', 'off');
    view('/settings/media');
    const testTone = await screen.findByRole('button', {
      name: 'Play test tone',
    });
    expect(testTone.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByLabelText('Unmute all sounds'));
    expect(testTone.hasAttribute('disabled')).toBe(false);
  });
  it('toggles listening off and back on without submitting a request', async () => {
    request.mockImplementation(async (url) =>
      Response.json(url === '/api/browser/session' ? { speech: true } : status),
    );
    const listen = vi
      .spyOn(wake, 'listenForWake')
      .mockReturnValue(new Promise(() => undefined));
    view('/satellite');
    const toggle = await screen.findByRole('button', {
      name: 'Stop listening',
      pressed: true,
    });
    expect(screen.queryByRole('button', { name: 'Talk' })).toBeNull();
    expect(screen.queryByLabelText('Mute microphone')).toBeNull();
    expect(toggle.nextElementSibling).toBe(
      screen.getByRole('textbox', { name: 'Message' }),
    );
    const update = listen.mock.calls[0][3];
    act(() => update('Waiting for Hey Jarvis'));
    expect(toggle.dataset.state).toBe('idle');
    act(() => update('Wake detected'));
    expect(toggle.dataset.state).toBe('active');
    expect(toggle.title).toContain('Wake detected');
    act(() => update('Listening for request'));
    expect(toggle.title).toContain('Listening for request');
    expect(toggle.dataset.state).toBe('active');
    fireEvent.click(toggle);
    expect(toggle.dataset.state).toBe('off');
    expect(toggle.title).toContain('Microphone disabled');
    expect(localStorage.getItem('microphoneMuted')).toBe('yes');
    expect(listen.mock.calls[0][2].aborted).toBe(true);
    fireEvent.click(
      screen.getByRole('button', { name: 'Resume listening', pressed: false }),
    );
    expect(listen).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Stop listening')).toBe(toggle);
    expect(localStorage.getItem('microphoneMuted')).toBe('no');
    expect(
      request.mock.calls.some(([url]) => url === '/api/speech/transcribe'),
    ).toBe(false);
  });
  it('starts under StrictMode and releases on hide', async () => {
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/session'
          ? { status: 'paired', speech: true }
          : status,
      ),
    );
    const listen = vi
      .spyOn(wake, 'listenForWake')
      .mockReturnValue(new Promise(() => undefined));
    view('/assistant', true);
    await waitFor(() => expect(listen).toHaveBeenCalledTimes(1));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    expect(listen.mock.calls[0][2].aborted).toBe(true);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(listen).toHaveBeenCalledTimes(2));
  });
  it('honors a previously saved mute on Assistant load until resumed', async () => {
    localStorage.setItem('microphoneMuted', 'yes');
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/session'
          ? { status: 'paired', speech: true }
          : status,
      ),
    );
    const listen = vi
      .spyOn(wake, 'listenForWake')
      .mockReturnValue(new Promise(() => undefined));
    view('/assistant');
    const resume = await screen.findByLabelText('Resume listening');
    expect(listen).not.toHaveBeenCalled();
    fireEvent.click(resume);
    await waitFor(() => expect(listen).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('progressbar')).toBeNull();
    act(() => listen.mock.calls[0][3]('Allow microphone access to continue'));
    expect(resume.dataset.state).toBe('pending');
    expect(resume.title).toContain('Allow microphone access');
    act(() => listen.mock.calls[0][3]('Waiting for Hey Jarvis'));
    expect(resume.dataset.state).toBe('idle');
    expect(resume.title).toContain('Microphone ready');
  });
  it('offers retry after a wake detector failure', async () => {
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/session'
          ? { status: 'paired', speech: true }
          : status,
      ),
    );
    vi.spyOn(wake, 'listenForWake').mockRejectedValue(Error());
    view('/satellite');

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Hands-free stopped',
    );
    expect(screen.queryByRole('button', { name: 'Talk' })).toBeNull();
    expect(screen.getByLabelText('Resume listening').dataset.state).toBe(
      'error',
    );
  });
  it('sends a completed transcript exactly once through the existing light route', async () => {
    const wave = audio.encodeVoice(new Float32Array(1600));
    const activate = mockWakeTurn(wave);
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
    await activate();

    expect(await screen.findByText('Desk is on. Verified.')).toBeTruthy();
    const turns = request.mock.calls.filter(
      ([url]) => url === '/api/browser/lights',
    );
    expect(turns).toHaveLength(1);
    const headers = new Headers(turns[0][1]?.headers);
    expect(headers.get('x-voice-turn')).toBe('1');
    expect(headers.get('x-turn-id')).toMatch(/^[a-f0-9-]{36}$/);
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
      const activate = mockWakeTurn();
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
      await activate();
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
    const activate = mockWakeTurn();
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ speech: true });
      if (url === '/api/speech/transcribe')
        return Response.json({ error: 'language_mismatch' }, { status: 422 });
      return Response.json(status);
    });
    view('/satellite');
    await activate();
    expect(
      await screen.findByText(/outside the configured language/),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Preparing reply')).toBeNull();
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
  it('does not retry a disconnected or duplicate browser write', async () => {
    request
      .mockRejectedValueOnce(Error('lost connection'))
      .mockResolvedValueOnce(new Response(null, { status: 409 }));
    const id = crypto.randomUUID(),
      session = crypto.randomUUID();
    const send = () =>
      lightTurn(
        'Turn on the desk light',
        session,
        new AbortController().signal,
        true,
        undefined,
        id,
      );
    await expect(send()).rejects.toThrow(/outcome unknown/);
    expect(request).toHaveBeenCalledTimes(1);
    await expect(send()).rejects.toThrow(/Duplicate request ignored/);
    expect(request).toHaveBeenCalledTimes(2);
    for (const [, init] of request.mock.calls)
      expect(new Headers(init?.headers).get('x-turn-id')).toBe(id);
  });
  it.each(['ready', 'failed', 'muted'])(
    'reveals a complete reply when speech is %s',
    async (mode) => {
      localStorage.setItem('microphoneMuted', 'yes');
      if (mode === 'muted') localStorage.setItem('spokenReplies', 'off');
      let finish: (value: Response) => void = () => undefined;
      const synthesis = new Promise<Response>((resolve) => {
        finish = resolve;
      });
      const start = vi.fn();
      vi.stubGlobal(
        'AudioContext',
        class {
          destination = {};
          resume = vi.fn().mockResolvedValue(undefined);
          close = vi.fn().mockResolvedValue(undefined);
          async decodeAudioData() {
            return { duration: 1, numberOfChannels: 1 };
          }
          createBufferSource() {
            return { connect: vi.fn(), start };
          }
        },
      );
      request.mockImplementation(async (url) => {
        if (url === '/api/browser/session')
          return Response.json({ status: 'paired', speech: true });
        if (url === '/api/inference/chat')
          return new Response(
            '{"type":"delta","text":"Finished answer"}\n{"type":"done"}\n',
            { headers: { 'Content-Type': 'application/x-ndjson' } },
          );
        if (url === '/api/speech/synthesize') return synthesis;
        return Response.json(status);
      });
      view('/assistant');
      await screen.findByLabelText('Resume listening');
      fireEvent.change(screen.getByLabelText('Message'), {
        target: { value: 'hello' },
      });
      fireEvent.click(screen.getByLabelText('Send message'));
      const called = () =>
        request.mock.calls.some(([url]) => url === '/api/speech/synthesize');
      if (mode !== 'muted') {
        await waitFor(() => expect(called()).toBe(true));
        expect(screen.queryByText('Finished answer')).toBeNull();
        expect(screen.getByLabelText('Preparing reply')).toBeTruthy();
        finish(
          mode === 'ready'
            ? new Response(new ArrayBuffer(46), {
                headers: {
                  'content-length': '46',
                  'content-type': 'audio/wav',
                },
              })
            : new Response(null, { status: 503 }),
        );
      }
      expect(await screen.findByText('Finished answer')).toBeTruthy();
      expect(screen.queryByLabelText('Preparing reply')).toBeNull();
      expect(screen.queryByText('Read aloud')).toBeNull();
      expect(called()).toBe(mode !== 'muted');
      expect(start).toHaveBeenCalledTimes(mode === 'ready' ? 1 : 0);
    },
  );
  it('waits for the visible transcript before showing reply dots', async () => {
    const activate = mockWakeTurn();
    let complete: (value: Response) => void = () => undefined;
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ speech: true });
      if (url === '/api/speech/transcribe')
        return new Promise((resolve) => {
          complete = resolve;
        });
      if (url === '/api/browser/lights') return new Promise(() => undefined);
      return Response.json(status);
    });
    view('/satellite');
    await activate();
    await screen.findByText('Cancel');
    expect(screen.queryByLabelText('Preparing reply')).toBeNull();
    complete(Response.json({ text: 'List lights' }));
    const dots = await screen.findByLabelText('Preparing reply');
    expect(
      dots.closest('article')?.contains(screen.getByText('List lights')),
    ).toBe(true);
  });
  it('discards late transcripts after cancellation', async () => {
    const activate = mockWakeTurn();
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
    await activate();
    await screen.findByText('Cancel');
    expect(screen.queryByLabelText('Preparing reply')).toBeNull();
    expect(screen.queryByText('Transcribing')).toBeNull();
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

  it('sends the light summary to speech and displays only the visualization', async () => {
    localStorage.setItem('microphoneMuted', 'yes');
    vi.stubGlobal(
      'AudioContext',
      class {
        resume = vi.fn().mockResolvedValue(undefined);
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    const text = 'Desk is on at 50%.';
    request.mockImplementation(async (url) => {
      if (url === '/api/browser/session')
        return Response.json({ status: 'paired', speech: true });
      if (url === '/api/browser/lights')
        return Response.json({
          kind: 'lights.list',
          text,
          lights: [{ name: 'Desk', state: 'on', percent: 50 }],
        });
      if (url === '/api/speech/synthesize')
        return new Response(null, { status: 503 });
      return Response.json(status);
    });
    view('/assistant');
    await screen.findByLabelText('Resume listening');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'Show all lights' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText('Desk')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.queryByText(text)).toBeNull();
    expect(request).toHaveBeenCalledWith(
      '/api/speech/synthesize',
      expect.objectContaining({ body: JSON.stringify({ text }) }),
    );
  });
  it('displays and filters 60 readings locally without sending another turn', async () => {
    const lights = Array.from({ length: 60 }, (_, i) => ({
      name: 'Dimmer ' + (i + 1),
      ...(i % 2 ? { state: 'off' } : { state: 'on', percent: 50 }),
    }));
    request.mockImplementation(async (url) =>
      Response.json(
        url === '/api/browser/lights'
          ? {
              kind: 'lights.list',
              lights,
              text: '30 of your 60 lights are on.',
            }
          : status,
      ),
    );
    view('/satellite');
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'List lights' },
    });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(await screen.findByText('Dimmer 1')).toBeTruthy();
    expect(screen.queryByText('30 of your 60 lights are on.')).toBeNull();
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
    const history = request.mock.calls
      .filter(([url]) => url === '/api/browser/lights')
      .map(([, init]) => JSON.parse(String(init?.body)).exchange);
    expect(new Set(history.slice(0, 6).map((x) => x.conversationId)).size).toBe(
      1,
    );
    expect(history[6].conversationId).not.toBe(history[0].conversationId);
    expect(new Set(history.map((x) => x.id)).size).toBe(7);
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
    expect((await screen.findByText('API connected')).title).toContain(
      'Connected',
    );
    expect(screen.getByText('busy')).toBeTruthy();
    expect(request.mock.calls.every(([, init]) => !init?.headers)).toBe(true);
  });
  it('distinguishes an installed model from one loaded for inference', async () => {
    request.mockResolvedValueOnce(
      Response.json({ ...status, inferenceReadiness: 'cold' }),
    );
    view('/admin/diagnostics');
    expect(await screen.findByText('Model available')).toBeTruthy();
    expect(screen.getByText('cold').title).toBe('Ollama - cold');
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
    await screen.findByLabelText('Preparing reply');
    expect(screen.queryByText('Partial reply')).toBeNull();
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
