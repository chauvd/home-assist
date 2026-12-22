import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
import { SATELLITE_LIGHTS, satelliteLights } from '../mcp/satellite-lights';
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
const lookup = vi.fn(async () => ({ lights: [light], state }));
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
  const module = await Test.createTestingModule({ imports: [AppModule] })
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
    text: 'Study Desk  |  on  50%',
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
    expect(lookup).toHaveBeenCalledTimes(requests);
    expect(execute).toHaveBeenCalledTimes(writes);
    expect(await (await post('List lights')).json()).toMatchObject({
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
    expect(execute).toHaveBeenCalledTimes(writes);
    execute
      .mockResolvedValueOnce({ outcome: 'verified' })
      .mockResolvedValueOnce({ outcome: 'verified' })
      .mockRejectedValueOnce(Error('lost response'));
    for (const message of ['Turn on the desk light', 'Dim it to 50 percent']) {
      expect(await (await post(message)).json()).toMatchObject({
        kind: 'action',
        outcome: 'verified',
      });
    }
    expect(await (await post('Turn it off')).json()).toMatchObject({
      kind: 'action',
      outcome: 'unknown',
    });
    expect(execute.mock.calls.slice(writes).map(([action]) => action)).toEqual([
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
    expect(execute).toHaveBeenCalledTimes(writes + 3);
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
