import { afterEach, it, expect, vi } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { homeConfig } from './home.config';
import { HomeAssistant } from './home-assistant';
import { registry } from './registry';

const entity = 'light.test';
const token = randomBytes(32).toString('hex');
const origin = 'https://test.invalid';
const adapter = new HomeAssistant({
  origin,
  token,
  approved: new Set([entity]),
});
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());

it('requires complete private configuration, distinct keys and a local client listener', () => {
  expect(homeConfig({})).toBeUndefined();
  const dir = mkdtempSync(join(tmpdir(), 'home-test-'));
  try {
    const env = {
      HOME_ASSISTANT_URL: origin,
      HOME_ASSISTANT_TOKEN_FILE: join(dir, 'token'),
      ASSISTANT_CLIENT_KEY_FILE: join(dir, 'key'),
      HOME_ASSISTANT_APPROVED_LIGHTS: entity,
    };
    writeFileSync(env.HOME_ASSISTANT_TOKEN_FILE, token);
    writeFileSync(env.ASSISTANT_CLIENT_KEY_FILE, token);
    expect(() => homeConfig(env)).toThrow();
    writeFileSync(
      env.ASSISTANT_CLIENT_KEY_FILE,
      randomBytes(32).toString('hex'),
    );
    expect(homeConfig(env)?.approved.has(entity)).toBe(true);
    expect(homeConfig(env)?.writer).toBeUndefined();
    expect(
      homeConfig({ ...env, HOME_ASSISTANT_URL: 'http://ha.local/' })?.origin,
    ).toBe('http://ha.local');
    const key = join(dir, 'writer');
    writeFileSync(key, randomBytes(32).toString('hex'));
    const writes = {
      ...env,
      ASSISTANT_WRITER_KEY_FILE: key,
      HOME_ASSISTANT_WRITABLE_LIGHTS: entity,
      HOME_ASSISTANT_LIGHTING_SCENES: 'scene.example',
    };
    expect(homeConfig(writes)?.writer?.scenes.has('scene.example')).toBe(true);
    const first = homeConfig(writes);
    first?.approved.clear();
    first?.writer?.lights.clear();
    const restarted = homeConfig(writes);
    expect([...(restarted?.approved ?? [])]).toEqual([entity]);
    expect([...(restarted?.writer?.lights ?? [])]).toEqual([entity]);
    expect(homeConfig(env)?.writer).toBeUndefined();
    for (const override of [
      { ASSISTANT_WRITER_KEY_FILE: env.ASSISTANT_CLIENT_KEY_FILE },
      { ASSISTANT_WRITER_KEY_FILE: undefined },
      { ASSISTANT_OPERATOR_KEY_FILE: key },
      { HOME_ASSISTANT_WRITABLE_LIGHTS: 'light.other' },
      { HOME_ASSISTANT_LIGHTING_SCENES: 'scene.*' },
    ])
      expect(() => homeConfig({ ...writes, ...override })).toThrow();
    for (const override of [
      { HOME_ASSISTANT_URL: 'http://test.invalid' },
      { HOME_ASSISTANT_URL: origin + '/api' },
      { HOME_ASSISTANT_URL: 'https://user@test.invalid' },
      { HOME_ASSISTANT_APPROVED_LIGHTS: 'switch.test' },
      { HOME_ASSISTANT_APPROVED_LIGHTS: 'light.*' },
      { API_BIND_HOST: '0.0.0.0' },
      { HOME_ASSISTANT_TOKEN_FILE: undefined },
    ])
      expect(() => homeConfig({ ...env, ...override })).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function mockSocket(replies: unknown[]) {
  const opened = vi.fn();
  const sent: unknown[] = [];
  const close = vi.fn();
  class Socket {
    close = close;
    onmessage?: (event: { data: string }) => void;
    constructor(url: string) {
      opened(url);
      this.receive({ type: 'auth_required' });
    }
    receive(data: unknown) {
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify(data) }));
    }
    send(raw: string) {
      sent.push(JSON.parse(raw));
      this.receive(replies.shift() ?? { type: 'unexpected' });
    }
  }
  vi.stubGlobal('WebSocket', Socket);
  return { sent, close, opened };
}
const auth = { type: 'auth_ok' };
const result = (id: number, value: unknown) => ({
  type: 'result',
  id,
  success: true,
  result: value,
});
const state = {
  entity_id: entity,
  state: 'on',
  attributes: { brightness: 99, secret: 'private' },
};
it('projects only approved areas and resolves inherited assignments in one exchange', async () => {
  const multiple = new HomeAssistant({
    origin,
    token,
    approved: new Set([entity, 'light.other']),
  });
  const { sent } = mockSocket([
    auth,
    result(1, {
      [entity]: { entity_id: entity, area_id: 'study' },
      'light.other': {
        entity_id: 'light.other',
        area_id: null,
        device_id: 'lamp',
      },
    }),
    result(2, [{ id: 'lamp', area_id: 'den' }]),
    result(3, [
      { area_id: 'study', name: 'Study' },
      { area_id: 'den', name: 'Den' },
      { area_id: 'hidden', name: 'Hidden' },
    ]),
  ]);
  expect(await multiple.listAreas(signal)).toEqual(['Den', 'Study']);
  expect(sent[1]).toEqual({
    id: 1,
    type: 'config/entity_registry/get_entries',
    entity_ids: [entity, 'light.other'],
  });
});
it.each([true, false])(
  'resolves an approved light and prioritizes its own area (%s)',
  async (direct) => {
    const request = vi.fn().mockResolvedValue(Response.json(state));
    vi.stubGlobal('fetch', request);
    const { sent, close } = mockSocket([
      auth,
      result(1, {
        entity_id: entity,
        area_id: direct ? 'office' : null,
        device_id: 'lamp',
      }),
      ...(direct ? [] : [result(2, [{ id: 'lamp', area_id: 'office' }])]),
      result(direct ? 2 : 3, [{ area_id: 'office', name: 'Office' }]),
    ]);
    expect(await adapter.readLight(entity, signal)).toEqual({
      entityId: entity,
      state: 'on',
      brightness: 99,
      area: 'Office',
    });
    expect(request).toHaveBeenCalledWith(
      origin + '/api/states/' + entity,
      expect.objectContaining({
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token },
      }),
    );
    expect(sent[0]).toEqual({ type: 'auth', access_token: token });
    expect(sent[1]).toEqual({
      id: 1,
      type: 'config/entity_registry/get',
      entity_id: entity,
    });
    expect(close).toHaveBeenCalledOnce();
  },
);
it('requires REST and authenticated WebSocket pong', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ message: 'OK' })),
  );
  const { sent } = mockSocket([auth, { id: 1, type: 'pong' }]);
  await adapter.health(signal);
  expect(sent[1]).toEqual({ id: 1, type: 'ping' });
});
it('rejects denied entities before fetch and malformed state before WebSocket', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  await expect(adapter.readLight('light.other', signal)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
  const socket = vi.fn();
  vi.stubGlobal('WebSocket', socket);
  for (const response of [
    Response.json({ ...state, entity_id: 'light.other' }),
    Response.json({ ...state, state: 'invalid' }),
    Response.json({ ...state, attributes: { brightness: 256 } }),
    new Response('x'.repeat(65537)),
    new Response(null, { status: 401 }),
  ]) {
    request.mockResolvedValueOnce(response);
    await expect(adapter.readLight(entity, signal)).rejects.toThrow();
  }
  expect(socket).not.toHaveBeenCalled();
});
it.each([[{ type: 'auth_invalid' }], [auth, { id: 2, type: 'pong' }]])(
  'closes failed WebSocket exchange %#',
  async (...frames) => {
    const { close } = mockSocket(frames);
    await expect(registry(origin, token, signal)).rejects.toThrow();
    expect(close).toHaveBeenCalledOnce();
  },
);
it('closes an interrupted registry request', async () => {
  const { close, opened } = mockSocket([]);
  const abort = new AbortController();
  const task = registry('http://10.0.0.4', token, abort.signal);
  await Promise.resolve();
  expect(opened).toHaveBeenCalledWith('ws://10.0.0.4/api/websocket');
  abort.abort();
  await expect(task).rejects.toThrow();
  expect(close).toHaveBeenCalledOnce();
});
