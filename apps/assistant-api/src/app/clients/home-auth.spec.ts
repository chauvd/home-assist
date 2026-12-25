import { AccountStore } from '../persistence/account-store';
import { LANGUAGE_MODEL } from '../inference/language-model';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { AppModule } from '../app.module';
import { configureHttp } from '../http';
import { HOME_CONFIG } from '../home/home.config';
import { WRITER } from '../home/home';
import { SATELLITE_LIGHTS } from '../mcp/satellite-lights';
import { assignments, HomeAuth } from './home-auth';

const dir = mkdtempSync(join(tmpdir(), 'simulated-identity-'));
const file = join(dir, 'assignments.json');
const owner = 'a'.repeat(32),
  other = 'b'.repeat(32);
const browserToken = randomUUID(),
  machineToken = randomUUID(),
  refreshed = randomUUID(),
  refresh = randomUUID();
const config = {
  origin: 'http://127.0.0.1:9812',
  token: randomUUID(),
  client: randomUUID(),
  approved: new Set(['light.desk', 'light.hall']),
  writer: {
    key: randomUUID(),
    lights: new Set(['light.desk']),
    scenes: new Set<string>(),
  },
};
const office = {
  id: 'office',
  userId: owner,
  control: true,
};
const hall = { id: 'hall', userId: other };
const robot = {
  ...office,
  id: 'speaker',
  tokenSha256: createHash('sha256').update(machineToken).digest('hex'),
};
function save(entries: unknown[] = [office, hall, robot]) {
  writeFileSync(file, JSON.stringify({ version: 1, satellites: entries }));
}
const draft = vi.fn(async function* () {
  yield 'reply';
});
const revoked = new Set<string>();
const lookup = vi.fn(async () => ({
  lights: [
    { id: 'light.desk', name: 'Desk', aliases: [] },
    { id: 'light.hall', name: 'Hall', aliases: [] },
  ],
  state: async () => ({ state: 'off' }),
}));
const execute = vi.fn(async () => ({ outcome: 'verified' }));
const revoke = vi.fn();
let app: NestExpressApplication, base: string, origin: string;
let challenge = '',
  refreshCount = 0;
const request = globalThis.fetch;
class FakeHA {
  onmessage?: (e: { data: string }) => void;
  constructor(url: string) {
    if (url !== 'ws://127.0.0.1:9812/api/websocket') throw Error();
    this.emit({ type: 'auth_required' });
  }
  emit(frame: object) {
    queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(frame) }));
  }
  send(raw: string) {
    const event = JSON.parse(raw);
    if (event.type === 'auth') {
      const ok =
        [machineToken, browserToken, refreshed].includes(event.access_token) &&
        !revoked.has(event.access_token);
      this.emit({ type: ok ? 'auth_ok' : 'auth_invalid' });
    } else if (event.type === 'auth/current_user')
      this.emit({
        type: 'result',
        success: true,
        id: event.id,
        result: { id: owner, is_active: true },
      });
    else throw Error();
  }
  close() {
    this.onmessage = undefined;
  }
}
beforeAll(async () => {
  save();
  vi.stubEnv('ASSISTANT_SATELLITES_FILE', file);
  vi.stubEnv('API_BIND_HOST', 'assistant-ingress');
  vi.stubEnv('ASSISTANT_BROWSER_LIGHTS', 'true');
  vi.stubEnv('ASSISTANT_BROWSER_LIGHT_WRITES', 'true');
  vi.stubGlobal('WebSocket', FakeHA);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const params = new URLSearchParams(String(init.body));
    if (url === config.origin + '/auth/revoke') {
      revoke(params.get('token'));
      return new Response(null);
    }
    if (
      url !== config.origin + '/auth/token' ||
      params.get('client_id') !== origin + '/'
    )
      throw Error();
    if (
      params.get('grant_type') === 'refresh_token' &&
      params.get('refresh_token') === refresh
    ) {
      refreshCount++;
      return Response.json({ access_token: refreshed, expires_in: 1800 });
    }
    if (
      params.get('code') !== 'valid' ||
      createHash('sha256')
        .update(params.get('code_verifier') ?? '')
        .digest('base64url') !== challenge
    )
      throw Error();
    return Response.json({
      access_token: browserToken,
      refresh_token: refresh,
      expires_in: 15,
    });
  });
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LANGUAGE_MODEL)
    .useValue({ chat: draft })
    .overrideProvider(HOME_CONFIG)
    .useValue(config)
    .overrideProvider(WRITER)
    .useValue({ execute })
    .overrideProvider(SATELLITE_LIGHTS)
    .useValue({ lookup })
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  configureHttp(app);
  await app.listen(0, '127.0.0.1');
  origin = await app.getUrl();
  base = origin + '/api';
  vi.stubEnv('ASSISTANT_BROWSER_PORT', new URL(origin).port);
});
afterEach(() => {
  save();
  revoked.clear();
  execute.mockClear();
  revoke.mockClear();
  refreshCount = 0;
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
function local(path: string, cookie = '', input?: object) {
  return request(base + path, {
    headers: {
      cookie,
      origin,
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
      'x-turn-id': randomUUID(),
    },
    method: input ? 'POST' : 'GET',
    body: input ? JSON.stringify(input) : undefined,
    redirect: 'manual',
  });
}
async function login(id = 'office', speech = true) {
  const start = await local('/browser/login', '', {
    id,
    speech,
    satellite: true,
  });
  const url = new URL((await start.json()).url);
  expect(url.origin).toBe(config.origin);
  expect(url.searchParams.get('redirect_uri')).toBe(base + '/browser/callback');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  challenge = url.searchParams.get('code_challenge') ?? '';
  const callback =
    base +
    '/browser/callback?code=valid&state=' +
    url.searchParams.get('state');
  const ticket = start.headers.get('set-cookie')?.split(';')[0] ?? '';
  const finish = (cookie: string) =>
    request(callback, { headers: { cookie }, redirect: 'manual' });
  expect((await finish('')).headers.get('location')).toBe('/?login=failed');
  const response = await finish(ticket);
  expect(response.status).toBe(303);
  expect((await finish(ticket)).headers.get('location')).toBe('/?login=failed');
  return response;
}
it('exchanges only a bound one-time login, refreshes and enforces HA revocation', async () => {
  expect((await local('/health/dependencies')).status).toBe(401);
  expect(
    (await local('/browser/pair', '', { code: 'c'.repeat(32) })).status,
  ).toBe(403);
  const response = await login();
  expect(response.headers.get('location')).toBe('/satellite');
  const setCookie =
    response.headers
      .getSetCookie()
      .find((c) => c.startsWith('assistant_session=')) ?? '';
  expect(setCookie).toContain('HttpOnly; SameSite=Strict');
  expect(setCookie).not.toContain(browserToken);
  const cookie = setCookie.split(';')[0];
  const session = await local('/browser/session', cookie);
  expect(await session.json()).toEqual({
    status: 'paired',
    speech: true,
    homeAuthenticated: true,
  });
  expect(refreshCount).toBe(1);
  const send = (message: string) =>
    local('/browser/lights', cookie, { message, sessionId: randomUUID() });
  expect((await (await send('List lights')).json()).lights).toEqual([
    { name: 'Desk', state: 'off' },
    { name: 'Hall', state: 'off' },
  ]);
  expect((await send('Turn on the hall light')).status).toBe(403);
  expect(execute).not.toHaveBeenCalled();
  expect((await send('Turn on the desk light')).status).toBe(200);
  expect(execute).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    refreshed,
  );
  revoked.add(refreshed);
  expect((await send('Turn on the desk light')).status).toBe(401);
  expect((await local('/browser/session', cookie)).status).toBe(401);
  expect(execute).toHaveBeenCalledTimes(1);
});
it('defaults to read only and honors the browser voice choice', async () => {
  save([{ id: office.id, userId: owner }]);
  const response = await login('office', false);
  const cookie = response.headers.getSetCookie()[0].split(';')[0];
  const ask = (extra: object = {}) =>
    local('/inference/chat', cookie, {
      message: 'Which lights can I control?',
      ...extra,
    });
  expect((await ask({ lighting: 'control' })).status).toBe(400);
  expect((await ask({ retention: 'account' })).status).toBe(400);
  expect((await ask()).status).toBe(200);
  expect(draft).toHaveBeenLastCalledWith(
    'Which lights can I control?',
    expect.anything(),
    {
      system: '',
      history: [],
      lighting: 'read',
      retention: 'session',
    },
  );
  expect(await (await local('/browser/session', cookie)).json()).toMatchObject({
    speech: false,
  });
  const send = (message: string) =>
    local('/browser/lights', cookie, { message, sessionId: randomUUID() });
  expect((await send('List lights')).status).toBe(200);
  expect((await send('Turn on the desk light')).status).toBe(403);
  expect(execute).not.toHaveBeenCalled();
});
it('rejects a different owner and releases the unused HA grant', async () => {
  const denied = await login('hall');
  expect(denied.headers.get('location')).toBe('/?login=failed');
  expect(revoke).toHaveBeenCalledWith(refresh);
});
it('revokes the remote refresh token and expires the local cookie on logout', async () => {
  const response = await login();
  const cookie = response.headers.getSetCookie()[0].split(';')[0];
  expect((await local('/browser/logout', cookie, {})).status).toBe(200);
  expect(revoke).toHaveBeenCalledWith(refresh);
  expect((await local('/browser/session', cookie)).status).toBe(401);
});
it('binds a dedicated token to its HA user, filters targets and rejects stale or revoked grants', async () => {
  const headers = { authorization: 'Bearer ' + machineToken };
  const me = () => request(base + '/clients/me', { headers });
  expect(await (await me()).json()).toMatchObject({ id: 'speaker' });
  const turn = randomUUID();
  const send = () =>
    request(base + '/satellite/turns', {
      method: 'POST',
      headers: {
        ...headers,
        'content-type': 'application/json',
        'x-turn-id': turn,
      },
      body: JSON.stringify({
        sessionId: randomUUID(),
        message: 'Turn on the desk light',
      }),
    });
  expect((await send()).status).toBe(200);
  expect(execute).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    machineToken,
  );
  expect((await send()).status).toBe(409);
  save([{ ...robot, userId: other }]);
  expect((await me()).status).toBe(401);
  save();
  revoked.add(machineToken);
  expect((await me()).status).toBe(401);
  expect(execute).toHaveBeenCalledTimes(1);
});
it('attaches a headless voice reaction to the last turn without generating a reply', async () => {
  const store = app.get(AccountStore);
  const rate = vi.spyOn(store, 'rate').mockResolvedValue({ feedback: 'down' });
  const sessionId = randomUUID();
  const send = (message: string) =>
    request(base + '/satellite/turns', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + machineToken,
        'content-type': 'application/json',
        'x-turn-id': randomUUID(),
        'x-voice-turn': '1',
      },
      body: JSON.stringify({ sessionId, message }),
    });
  try {
    expect((await send('List lights')).status).toBe(200);
    const before = draft.mock.calls.length;
    expect(await (await send("That didn't work.")).json()).toEqual({
      kind: 'feedback',
      feedback: 'down',
      text: '',
    });
    expect(rate).toHaveBeenCalledWith(owner, {
      id: expect.any(String),
      reaction: "That didn't work.",
    });
    expect(draft.mock.calls.length).toBe(before);
    expect(execute).not.toHaveBeenCalled();
  } finally {
    rate.mockRestore();
  }
});
it('reloads the operator assignment and honors removal after restart', async () => {
  const loginMachine = () =>
    new HomeAuth(config).machine('Bearer ' + machineToken);
  expect((await loginMachine()).assignment.control).toBe(true);
  save([office, hall, { ...robot, control: false }]);
  expect((await loginMachine()).assignment.control).toBe(false);
  save([office, hall]);
  await expect(loginMachine()).rejects.toThrow();
});
it('rejects malformed, duplicated and out-of-policy assignments', () => {
  for (const entries of [
    [office, office],
    [{ ...office, devices: ['light.other'] }],
    [{ ...hall, control: 'true' }],
    [{ ...hall, area: 'Hall' }],
    [{ ...office, token: 'forbidden' }],
    [{ ...office, speech: true }],
  ]) {
    expect(() =>
      assignments(JSON.stringify({ version: 1, satellites: entries }), config),
    ).toThrow();
  }
});

it('binds stored turns to the signed-in account and excludes speech summaries', async () => {
  const store = app.get(AccountStore);
  const history = vi.spyOn(store, 'record').mockResolvedValue(undefined);
  const memory = vi
    .spyOn(store, 'context')
    .mockResolvedValue({ system: 'memory', history: [] });
  const profile = vi
    .spyOn(store, 'profile')
    .mockResolvedValue({ order: 'name', memory: [], history: [], events: [] });
  const audit = vi.spyOn(store, 'audit');
  const connected = vi.spyOn(store, 'enabled', 'get').mockReturnValue(true);
  try {
    expect(
      (await local('/browser/profile', '', { action: 'review' })).status,
    ).toBe(401);
    const cookie = (await login()).headers.getSetCookie()[0].split(';')[0];
    expect(
      (await local('/browser/profile', cookie, { action: 'review' })).status,
    ).toBe(200);
    expect(profile).toHaveBeenCalledWith(owner, { action: 'review' });
    const exchange = {
      id: randomUUID(),
      conversationId: randomUUID(),
      transcript: 'Hello!',
    };
    expect(
      (
        await local('/browser/feedback', cookie, {
          id: exchange.id,
          feedback: 'up',
          owner,
        })
      ).status,
    ).toBe(400);
    expect(
      (await local('/browser/recording', cookie, { id: 'invalid' })).status,
    ).toBe(400);
    expect(
      (
        await local('/inference/chat', cookie, {
          message: 'hello',
          exchange,
          stream: true,
        })
      ).status,
    ).toBe(200);
    expect(history).toHaveBeenCalledWith(owner, 'hello', 'reply', exchange);
    expect(memory).toHaveBeenCalledWith(owner);
    expect(draft).toHaveBeenCalledWith('hello', expect.anything(), {
      system: 'memory',
      history: [],
      lighting: 'control',
      retention: 'account',
    });
    expect(
      (
        await local('/inference/chat', cookie, {
          message: 'summarize',
          purpose: 'speech-summary',
        })
      ).status,
    ).toBe(200);
    expect(history).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit).toHaveBeenCalledWith(owner, expect.any(String), {
      operation: 'chat',
      outcome: 'completed',
      elapsedMs: expect.any(Number),
    });
    expect(memory).toHaveBeenCalledTimes(1);
    expect(
      (
        await local('/browser/lights', cookie, {
          message: 'List lights',
          sessionId: randomUUID(),
        })
      ).status,
    ).toBe(200);
    expect(history).toHaveBeenLastCalledWith(
      owner,
      'List lights',
      expect.any(String),
      expect.objectContaining({ conversationId: expect.any(String) }),
    );
    expect(audit).toHaveBeenCalledWith(
      owner,
      expect.any(String),
      expect.objectContaining({ outcome: 'lights.list' }),
      expect.objectContaining({
        before: expect.stringContaining('Desk'),
        fallback: 'unavailable',
        verification: 'read',
      }),
    );
    revoked.add(refreshed);
    expect(
      (await local('/browser/profile', cookie, { action: 'clearHistory' }))
        .status,
    ).toBe(401);
    expect(profile).toHaveBeenCalledTimes(1);
  } finally {
    history.mockRestore();
    memory.mockRestore();
    profile.mockRestore();
    audit.mockRestore();
    connected.mockRestore();
  }
});
