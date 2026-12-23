import { HomeAuth } from '../clients/home-auth';
import { UnauthorizedException } from '@nestjs/common';
import { BrowserSessions } from '../clients/browser';
import { Settings } from '../configuration/settings';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, it, expect, vi } from 'vitest';
import { AppModule } from '../app.module';
import { grantHousehold, keyName, provision } from '../clients/registry';
import { configureHttp } from '../http';
import { HOME_CONFIG } from '../home/home.config';
import { WRITER, type LightingWriter } from '../home/home';
import {
  SATELLITE_LIGHTS,
  satelliteLights,
  type SatelliteLights,
} from '../mcp/satellite-lights';
import { LANGUAGE_MODEL } from '../inference/language-model';
import { interpret, resolveLight } from './satellite-intent';
import { SatelliteService } from './satellite.service';

const dir = mkdtempSync(join(tmpdir(), 'satellite-'));
const light = { id: 'light.desk', name: 'Study Desk', aliases: ['Desk'] };
const state = vi.fn(
  async (): Promise<{ state: 'on' | 'off'; brightness?: number }> => ({
    state: 'off',
  }),
);
const lookup = vi.fn<SatelliteLights['lookup']>(async () => ({
  lights: [light],
  state,
}));
const execute = vi.fn<LightingWriter['execute']>();
const chat = vi.fn(async function* () {
  yield 'Turn on the desk light';
});
let api: NestExpressApplication;
let endpoint: string;
let key: string;
beforeAll(async () => {
  vi.stubEnv('ASSISTANT_CLIENT_REGISTRY', dir);
  provision(dir, dir, 'ensure');
  key = readFileSync(join(dir, keyName), 'utf8');
  const settingsFile = join(dir, 'settings.json');
  writeFileSync(
    settingsFile,
    JSON.stringify({
      schemaVersion: 1,
      intents: {
        'lights.list': { aliases: ['inventory lamps'] },
        'lights.on': { aliases: ['illuminate {entity}'] },
      },
    }),
  );
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Settings)
    .useValue(new Settings({ ASSISTANT_CONFIG_FILE: settingsFile }))
    .overrideProvider(HOME_CONFIG)
    .useValue({
      approved: new Set([light.id]),
      writer: { lights: new Set([light.id]), scenes: new Set() },
    })
    .overrideProvider(WRITER)
    .useValue({ execute })
    .overrideProvider(SATELLITE_LIGHTS)
    .useValue({ lookup })
    .overrideProvider(LANGUAGE_MODEL)
    .useValue({ chat })
    .compile();
  api = module.createNestApplication<NestExpressApplication>();
  configureHttp(api);
  await api.listen(0, '127.0.0.1');
  endpoint = (await api.getUrl()) + '/api/satellite/turns';
});
afterAll(async () => {
  await api?.close();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});
function request(sessionId: string, message: string | null, token = key) {
  return fetch(endpoint, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      message === null ? { sessionId, reset: true } : { sessionId, message },
    ),
  });
}
async function send(id: string, message: string | null) {
  const reply = await request(id, message);
  expect(reply.status).toBe(200);
  return reply.json();
}
it('keeps chat, scoped reads and writes separate across grants and conversations', async () => {
  const id = randomUUID();
  expect((await request(id, 'List lights', 'wrong')).status).toBe(401);
  expect((await request(id, 'List lights')).status).toBe(403);
  expect(lookup).not.toHaveBeenCalled();
  expect(await send(id, 'Why is the sky blue?')).toMatchObject({
    kind: 'chat',
  });
  expect(execute).not.toHaveBeenCalled();
  grantHousehold(dir, 'read');
  state.mockResolvedValueOnce({ state: 'on', brightness: 128 });
  expect(await send(id, 'What lights do I have?')).toMatchObject({
    kind: 'lights.list',
    text: 'Study Desk is on at 50%.',
    lights: [{ name: 'Study Desk', state: 'on', percent: 50 }],
  });
  expect(await send(randomUUID(), 'Is it on?')).toMatchObject({
    kind: 'clarify',
  });
  expect(await send(id, 'Is it on?')).toMatchObject({
    kind: 'lights.state',
    text: 'Study Desk is off.',
  });
  state
    .mockResolvedValueOnce({ state: 'on', brightness: 85 })
    .mockResolvedValueOnce({ state: 'on' });
  expect(await send(id, 'What percentage is it set to?')).toMatchObject({
    text: 'Study Desk is on at 33%.',
  });
  expect(await send(id, 'How bright is the desk light?')).toMatchObject({
    text: 'Study Desk is on, but brightness is unavailable.',
  });
  expect(await send(id, 'Get dimmer percentage')).toMatchObject({
    text: 'Study Desk is off.',
  });
  expect(
    await send(id, 'What is the brightness of the desk light?'),
  ).toMatchObject({ kind: 'lights.state' });
  expect(await send(id, 'What percentage is the dimmer at?')).toMatchObject({
    text: 'Study Desk is off.',
  });
  state.mockRejectedValueOnce(Error('offline'));
  expect(await send(id, 'List lights')).toMatchObject({ kind: 'unavailable' });
  expect((await request(id, 'Illuminate the desk light')).status).toBe(403);
  expect((await request(id, 'Turn it on')).status).toBe(403);
  expect(execute).not.toHaveBeenCalled();
  await send(id, 'List lights');
  grantHousehold(dir, 'chat');
  expect((await request(id, 'Is it on?')).status).toBe(403);
  grantHousehold(dir, 'write');
  expect(await send(id, 'Turn it on')).toMatchObject({ kind: 'clarify' });
  expect(await send(id, 'Is the desk light on?')).toMatchObject({
    kind: 'lights.state',
  });
  execute.mockResolvedValueOnce({ outcome: 'verified' }).mockResolvedValueOnce({
    outcome: 'executed',
    observed: { state: 'on', brightness: 85 },
  });
  expect(await send(id, 'Turn it on')).toMatchObject({ outcome: 'verified' });
  expect(await send(id, 'Dim it to 50 percent')).toMatchObject({
    outcome: 'executed',
    text: expect.stringContaining('last reported on at 33%'),
    observed: { state: 'on', brightness: 85 },
  });
  expect(execute).toHaveBeenCalledTimes(2);
  expect(execute.mock.calls[1][0]).toEqual({
    tool: 'lights.brightness',
    arguments: { entityId: light.id, brightness: 128 },
  });
  expect(await send(id, 'Turn on the hall light')).toMatchObject({
    kind: 'clarify',
  });
  expect(execute).toHaveBeenCalledTimes(2);
  await send(id, 'List lights');
  await send(id, null);
  expect(await send(id, 'Is it on?')).toMatchObject({ kind: 'clarify' });
  state.mockRejectedValueOnce(Error('offline'));
  expect(await send(id, 'Is the desk light off?')).toMatchObject({
    kind: 'unavailable',
  });
  expect(await send(id, 'Tell me a joke')).toMatchObject({ kind: 'chat' });
  expect(execute).toHaveBeenCalledTimes(2);
  lookup.mockImplementationOnce(async () => {
    grantHousehold(dir, 'read');
    return { lights: [light], state };
  });
  expect((await request(id, 'Turn on the desk light')).status).toBe(403);
  expect(execute).toHaveBeenCalledTimes(2);
  provision(dir, dir, 'revoke');
  expect((await request(id, 'List lights')).status).toBe(401);
});
it('refuses ambiguous aliases and malformed commands', () => {
  expect(
    resolveLight([light, { ...light, id: 'light.other' }], 'desk'),
  ).toBeUndefined();
  expect(interpret('List all lights.')).toEqual({ kind: 'list' });
  expect(interpret('Dim it to 101%')).toEqual({ kind: 'clarify' });
  expect(interpret('Is the desk light on?')).toMatchObject({ kind: 'state' });
});

it('requires a current paired browser session and an independent write grant', async () => {
  const direct = globalThis.fetch;
  const url = endpoint.replace('/satellite/turns', '/browser/lights');
  const target = new URL(url);
  const sessionId = randomUUID();
  const headers = {
    origin: target.origin,
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
    cookie: 'assistant_session=' + 'a'.repeat(64),
  };
  const post = (message: string, extra = {}) =>
    direct(url, {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify({ message, sessionId }),
    });
  vi.stubEnv('ASSISTANT_BROWSER_PORT', target.port);
  vi.stubEnv('API_BIND_HOST', '127.0.0.1');
  vi.stubEnv('ASSISTANT_BROWSER_LIGHTS', 'false');
  vi.stubEnv('ASSISTANT_BROWSER_LIGHT_WRITES', undefined);
  let paired = true;
  const check = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      if (String(input) !== target.origin + '/api/browser/session')
        throw Error('Unexpected verification address');
      return paired
        ? Response.json({ status: 'paired' })
        : new Response(null, { status: 401 });
    });
  const writes = execute.mock.calls.length;
  const requests = lookup.mock.calls.length;
  try {
    expect((await post('List lights')).status).toBe(403);
    vi.stubEnv('ASSISTANT_BROWSER_LIGHTS', 'true');
    expect(
      (await post('List lights', { origin: 'http://example.invalid' })).status,
    ).toBe(403);
    expect((await post('List lights', { cookie: '' })).status).toBe(401);
    expect(
      (await post('List lights', { authorization: 'Bearer invalid' })).status,
    ).toBe(403);
    expect(check).not.toHaveBeenCalled();
    expect((await post('Turn on the desk light')).status).toBe(403);
    expect((await post('Dim the desk light to 50%')).status).toBe(403);
    expect((await post('Hello')).status).toBe(403);
    const catalog = await direct(url.replace('/lights', '/phrases'), {
      headers,
    });
    expect(catalog.status).toBe(200);
    const { revision, phrases } = await catalog.json();
    expect(phrases).toContainEqual({
      id: 'lights.list',
      template: 'inventory lamps',
    });
    expect(
      (await post('Inventory lamps', { 'x-phrase-revision': randomUUID() }))
        .status,
    ).toBe(403);
    expect(lookup).toHaveBeenCalledTimes(requests);
    expect(execute).toHaveBeenCalledTimes(writes);
    expect(
      await (
        await post('Inventory lamps', { 'x-phrase-revision': revision })
      ).json(),
    ).toMatchObject({
      kind: 'lights.list',
    });
    expect(await (await post('Is it on?')).json()).toMatchObject({
      kind: 'lights.state',
    });
    expect(lookup).toHaveBeenCalledTimes(requests + 2);
    vi.stubEnv('ASSISTANT_BROWSER_LIGHT_WRITES', 'true');
    // A read-only reference cannot be reused after elevation.
    expect(await (await post('Turn it off')).json()).toMatchObject({
      kind: 'clarify',
    });
    expect(
      (
        await post('Turn on the desk light', {
          origin: 'http://example.invalid',
        })
      ).status,
    ).toBe(403);
    expect(await (await post('Turn on the hall light')).json()).toMatchObject({
      kind: 'clarify',
    });
    for (const message of [
      'Turn on the hall light and dim it to fifty percent.',
      'Turn on the desk light and dim it to 101%',
      'Turn on the desk light and the hall light and dim them to 50%',
    ]) {
      expect(await (await post(message)).json()).toMatchObject({
        kind: 'clarify',
      });
    }
    expect(execute).toHaveBeenCalledTimes(writes);
    const audit = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      for (const message of [
        'Dim the desk light to 50%',
        'Turn on the desk light and dim it to fifty percent.',
      ]) {
        execute.mockResolvedValueOnce({ outcome: 'verified' });
        expect(await (await post(message)).json()).toMatchObject({
          kind: 'action',
          outcome: 'verified',
        });
        expect(execute.mock.lastCall?.[0]).toEqual({
          tool: 'lights.brightness',
          arguments: { entityId: light.id, brightness: 128 },
        });
      }
      const events = audit.mock.calls
        .map(([line]) => JSON.parse(line))
        .filter((e) => e.event === 'satellite.turn');
      expect(events).toHaveLength(2);
      for (const event of events)
        expect(event).toEqual({
          event: 'satellite.turn',
          operation: 'brightness',
          outcome: 'verified',
          requestId: expect.any(String),
        });
    } finally {
      audit.mockRestore();
    }
    execute
      .mockResolvedValueOnce({ outcome: 'verified' })
      .mockResolvedValueOnce({ outcome: 'verified' })
      .mockRejectedValueOnce(Error('lost response'));
    expect(
      interpret('Turn on the desk light, and dim it to fifty percent.'),
    ).toEqual(interpret('Dim the desk light to 50 percent'));
    for (const message of [
      'Turn on the desk light',
      'Turn on the desk light and dim it to 50 percent',
    ]) {
      expect(await (await post(message)).json()).toMatchObject({
        kind: 'action',
        outcome: 'verified',
      });
    }
    expect(await (await post('Turn it off')).json()).toMatchObject({
      kind: 'action',
      outcome: 'unknown',
    });
    expect(
      execute.mock.calls.slice(writes + 2).map(([action]) => action),
    ).toEqual([
      { tool: 'lights.on', arguments: { entityId: light.id } },
      {
        tool: 'lights.brightness',
        arguments: { entityId: light.id, brightness: 128 },
      },
      { tool: 'lights.off', arguments: { entityId: light.id } },
    ]);
    lookup.mockImplementationOnce(async () => {
      paired = false;
      return { lights: [light], state };
    });
    expect((await post('Turn off the desk light')).status).toBe(403);
    paired = false;
    expect((await post('Turn on the desk light')).status).toBe(401);
    expect(execute).toHaveBeenCalledTimes(writes + 5);
  } finally {
    check.mockRestore();
  }
});

it('rejects browser write configuration without a single scoped light and no scenes', () => {
  const env = {
    API_BIND_HOST: '127.0.0.1',
    ASSISTANT_BROWSER_LIGHT_WRITES: 'true',
    ASSISTANT_BROWSER_LIGHTS: 'true',
    ASSISTANT_SATELLITE_MCP: 'true',
  };
  const config = {
    origin: 'http://127.0.0.1',
    token: '',
    client: '',
    approved: new Set([light.id]),
    writer: { key: '', lights: new Set([light.id]), scenes: new Set<string>() },
  };
  expect(() => satelliteLights(null, env)).toThrow();
  expect(() =>
    satelliteLights(config, { ...env, ASSISTANT_BROWSER_LIGHTS: 'false' }),
  ).toThrow();
  expect(() =>
    satelliteLights(config, { ...env, API_BIND_HOST: '0.0.0.0' }),
  ).toThrow();
  expect(satelliteLights(config, env)).toBeTruthy();
  config.writer.scenes.add('scene.other');
  expect(() => satelliteLights(config, env)).toThrow();
});

it('does not inherit Compose workstation grants for integrated terminal turns', async () => {
  const separate = mkdtempSync(join(dir, 'terminal-'));
  provision(separate, separate, 'ensure');
  const terminalKey = readFileSync(join(separate, keyName), 'utf8');
  vi.stubEnv('API_BIND_HOST', 'assistant-ingress');
  vi.stubEnv('ASSISTANT_TURN_REGISTRY', separate);
  try {
    const send = (token: string) => request(randomUUID(), 'List lights', token);
    expect((await send(key)).status).toBe(401);
    expect((await send(terminalKey)).status).toBe(403);
    grantHousehold(separate, 'read');
    expect((await send(terminalKey)).status).toBe(200);
    provision(separate, separate, 'revoke');
    expect((await send(terminalKey)).status).toBe(401);
  } finally {
    vi.stubEnv('ASSISTANT_TURN_REGISTRY', undefined);
    vi.stubEnv('API_BIND_HOST', '127.0.0.1');
  }
});
it('uses the paired session in-process for integrated lights and fails closed after sign-out', async () => {
  const target = new URL(endpoint);
  const url = endpoint.replace('/satellite/turns', '/browser/lights');
  const sessions = api.get(BrowserSessions);
  const verify = vi.spyOn(sessions, 'valid').mockReturnValue(true);
  const headers = {
    origin: target.origin,
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
    cookie: 'assistant_session=' + 'a'.repeat(64),
  };
  const post = (message: string) =>
    fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ message, sessionId: randomUUID() }),
    });
  const before = execute.mock.calls.length;
  vi.stubEnv('API_BIND_HOST', 'assistant-ingress');
  vi.stubEnv('ASSISTANT_BROWSER_PORT', target.port);
  vi.stubEnv('ASSISTANT_BROWSER_LIGHTS', 'true');
  vi.stubEnv('ASSISTANT_BROWSER_LIGHT_WRITES', 'false');
  try {
    expect((await post('List lights')).status).toBe(200);
    expect((await post('Turn on the desk light')).status).toBe(403);
    verify.mockReturnValue(false);
    expect((await post('List lights')).status).toBe(401);
    expect(execute).toHaveBeenCalledTimes(before);
  } finally {
    verify.mockRestore();
    vi.stubEnv('API_BIND_HOST', '127.0.0.1');
  }
});
it('routes natural dimmer questions to household policy rather than open chat', () => {
  expect(interpret('Is the desk dimmer still lit?')).toEqual({
    kind: 'clarify',
  });
});
it('uses only a reviewed read for model selection and preserves deterministic shortcuts', async () => {
  const service = api.get(SatelliteService);
  const selectRead = vi.fn(async () => 'brightness' as const);
  const actor = {
    id: 'synthetic',
    revision: 'r',
    scopes: ['home.read'] as const,
    stillAuthorized: async () => true,
    selectRead,
  };
  const turn = (message: string) =>
    service.turn(
      { message, sessionId: randomUUID() },
      actor,
      AbortSignal.timeout(3000),
      randomUUID(),
    );
  const writes = execute.mock.calls.length;
  const checked = vi.fn(
    async (
      _id: string,
      signal: AbortSignal,
      permit?: (signal: AbortSignal) => Promise<boolean>,
    ) => {
      if (!permit || !(await permit(signal))) throw Error();
      return { state: 'on' as const, brightness: 128 };
    },
  );
  lookup.mockResolvedValueOnce({ lights: [light], state: checked });
  expect(
    await turn('What level is the study desk light running at?'),
  ).toMatchObject({ kind: 'lights.state', text: 'Study Desk is on at 50%.' });
  expect(await turn('Is the hall light still lit?')).toMatchObject({
    kind: 'clarify',
  });
  expect(await turn('List lights')).toMatchObject({ kind: 'lights.list' });
  expect(selectRead).toHaveBeenCalledTimes(1);
  expect(execute).toHaveBeenCalledTimes(writes);
});

it('expires references and cancels before a delayed lookup can issue a write', async () => {
  const service = api.get(SatelliteService);
  const actor = {
    id: 'synthetic',
    scopes: ['home.read', 'home.write'] as const,
    revision: 'first',
    stillAuthorized: async () => true,
  };
  const sessionId = randomUUID();
  const controller = new AbortController();
  const turn = (message: string) =>
    service.turn(
      { message, sessionId },
      actor,
      controller.signal,
      randomUUID(),
    );
  vi.useFakeTimers();
  try {
    await turn('List lights');
    await vi.advanceTimersByTimeAsync(600001);
    expect(await turn('Is it on?')).toMatchObject({ kind: 'clarify' });
  } finally {
    vi.useRealTimers();
  }
  const count = execute.mock.calls.length;
  lookup.mockImplementationOnce(async () => {
    controller.abort();
    return { lights: [light], state };
  });
  await expect(turn('Turn on the desk light')).rejects.toThrow();
  expect(execute).toHaveBeenCalledTimes(count);
});

it.each([
  'List lights',
  'List all lights!',
  'Show me my lights',
  'Please list all the lights',
  'What lights do I have?',
  'Show all dimmers',
])('unifies inventory wording %s', (message) => {
  expect(interpret(message)).toEqual({ kind: 'list' });
});
it.each([
  'Dim it to 50%',
  'Dim it to fifty percent',
  'Set it to half brightness',
  'Please set it to 50 percent.',
])('normalizes brightness %s', (message) => {
  expect(interpret(message)).toEqual({
    kind: 'brightness',
    target: 'it',
    percent: 50,
  });
});
it('normalizes read and power synonyms and clarifies overlapping matches', () => {
  expect(interpret('Switch on the desk light')).toEqual(
    interpret('Turn the desk light on'),
  );
  expect(interpret('Check the desk light')).toEqual(
    interpret("What's the status of the desk light?"),
  );
  expect(
    interpret('adjust it to twenty-five percent', [
      { id: 'lights.brightness.set', template: 'adjust {entity} to {percent}' },
    ]),
  ).toEqual({ kind: 'brightness', target: 'it', percent: 25 });
  expect(
    interpret('Turn on the desk light', [
      { id: 'lights.off', template: 'turn on {entity}' },
    ]),
  ).toEqual({ kind: 'clarify' });
  expect(interpret('Turn on the desk light off')).toEqual({ kind: 'clarify' });
});

it('isolates two authenticated sessions, rotates and revokes grants and rejects replay after reconnect', async () => {
  const sessions = api.get(BrowserSessions);
  const auth = api.get(HomeAuth);
  const enabled = vi.spyOn(auth, 'enabled', 'get').mockReturnValue(true);
  const revoked = new Set<string>();
  const verify = vi.spyOn(auth, 'verify').mockImplementation(async (grant) => {
    if (revoked.has(grant.token)) throw new UnauthorizedException();
  });
  const register = (id: string, token: string) =>
    sessions.issue(true, {
      token,
      expires: Infinity,
      assignment: {
        id,
        userId: 'a'.repeat(32),
        control: true,
      },
    });
  const origin = new URL(endpoint).origin;
  const url = endpoint.replace('/satellite/turns', '/browser/lights');
  const sessionId = randomUUID();
  const send = (
    token: string,
    message: string,
    turn: string = randomUUID(),
    voice = false,
  ) =>
    fetch(url, {
      method: 'POST',
      headers: {
        origin,
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        cookie: 'assistant_session=' + token,
        ...(turn ? { 'x-turn-id': turn } : {}),
        ...(voice ? { 'x-voice-turn': '1' } : {}),
        connection: 'close',
      },
      body: JSON.stringify({ message, sessionId }),
    });
  const before = execute.mock.calls.length;
  const study = light;
  const hall = {
    id: 'light.hall',
    name: 'Hall lamp',
    aliases: ['Lamp'],
  };
  lookup.mockImplementation(async (_, token) => ({
    lights: token === 'south-1' ? [hall] : [study],
    state,
  }));
  vi.stubEnv('API_BIND_HOST', 'assistant-ingress');
  vi.stubEnv('ASSISTANT_BROWSER_PORT', new URL(endpoint).port);
  vi.stubEnv('ASSISTANT_BROWSER_LIGHTS', 'true');
  vi.stubEnv('ASSISTANT_BROWSER_LIGHT_WRITES', 'true');
  try {
    const a = register('north', 'north-1');
    const b = register('south', 'south-1');
    const lists = await Promise.all(
      [a, b].map(async (token) => (await send(token, 'List lights')).json()),
    );
    expect(lists[0].lights.map((l: { name: string }) => l.name)).toEqual([
      'Study Desk',
    ]);
    expect(lists[1].lights.map((l: { name: string }) => l.name)).toEqual([
      'Hall lamp',
    ]);
    expect(
      await (await send(b, 'Turn on the desk light')).json(),
    ).toMatchObject({ kind: 'clarify' });
    expect((await send(b, 'Turn on the hall lamp')).status).toBe(403);
    lookup.mockResolvedValueOnce({ lights: [], state });
    expect(
      await (await send(a, 'Turn on the desk light')).json(),
    ).toMatchObject({ kind: 'clarify' });
    expect((await send(a, 'Turn on the desk light', '')).status).toBe(400);
    lookup.mockResolvedValueOnce({
      lights: [study, { ...study, id: 'light.other' }],
      state,
    });
    expect(
      await (await send(a, 'Turn on the desk light')).json(),
    ).toMatchObject({ kind: 'clarify' });
    expect(execute).toHaveBeenCalledTimes(before);
    const id = randomUUID();
    execute.mockResolvedValueOnce({ outcome: 'verified' });
    expect(
      await (await send(a, 'Turn on the desk light', id, true)).json(),
    ).toMatchObject({ outcome: 'verified' });
    expect((await send(a, 'Turn on the desk light', id)).status).toBe(409);
    const nearby = register('nearby', 'third');
    expect(
      (await send(nearby, 'Turn on the desk light', randomUUID(), true)).status,
    ).toBe(409);
    revoked.add('north-1');
    expect((await send(a, 'Turn on the desk light')).status).toBe(401);
    const replacement = register('north', 'north-2');
    expect((await send(replacement, 'List lights')).status).toBe(200);
    lookup.mockImplementationOnce(async () => {
      revoked.add('north-2');
      return { lights: [study], state };
    });
    expect((await send(replacement, 'Turn on the desk light')).status).toBe(
      403,
    );
    expect((await send(replacement, 'Turn on the desk light')).status).toBe(
      401,
    );
    expect((await send(b, 'List lights')).status).toBe(200);
    expect(execute).toHaveBeenCalledTimes(before + 1);
  } finally {
    enabled.mockRestore();
    verify.mockRestore();
    lookup.mockImplementation(async () => ({ lights: [light], state }));
    vi.stubEnv('API_BIND_HOST', '127.0.0.1');
    vi.stubEnv('ASSISTANT_BROWSER_LIGHT_WRITES', 'false');
  }
});
