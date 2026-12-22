import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { configureHttp } from './http';
import { operations } from './openapi/operations';
import { Settings } from './configuration/settings';
import { HOME_CONFIG } from './home/home.config';
import { HOME, type HomeProvider } from './home/home';
import { LANGUAGE_MODEL } from './inference/language-model';
import { RECOGNIZER, SYNTHESIZER } from './speech/speech';

const id = 'light.test';
const client = randomBytes(32).toString('hex');
const headers = { authorization: 'Bearer ' + client };
const readLight = vi.fn<HomeProvider['readLight']>();
const health = vi.fn<HomeProvider['health']>().mockResolvedValue(undefined);
let app: NestExpressApplication;
let url: string;
const logs: string[] = [];
it('discovers the public HTTP surface without leaking household settings', async () => {
  const res = await fetch(url + '/openapi.json');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/json');
  const spec = await res.json();
  expect(spec.openapi).toBe('3.0.3');
  const ids = Object.values<Record<string, { operationId: string }>>(
    spec.paths,
  ).flatMap((methods) => Object.values(methods).map((op) => op.operationId));
  expect(ids.sort()).toEqual(Object.keys(operations).sort());
  const light = spec.paths['/api/home/lights/{id}'].get;
  expect(spec.paths['/api/agent/actions'].post.security).toEqual([
    { writer: [] },
  ]);
  expect(spec.paths['/api/agent'].post.security).toEqual([{ reader: [] }]);
  expect(light.parameters[0]).toMatchObject({
    name: 'id',
    required: true,
    in: 'path',
  });
  expect(light.security).toEqual([{ reader: [] }]);
  expect(spec.paths['/api/home/health'].get.security).toEqual(light.security);
  expect(spec.paths['/api/health'].get.security).toBeUndefined();
  expect(
    spec.paths['/api/inference/chat'].post.responses[200].content[
      'application/x-ndjson'
    ],
  ).toBeDefined();
  expect(
    spec.paths['/api/speech/transcribe'].post.requestBody.content['audio/wav']
      .schema.format,
  ).toBe('binary');
  expect(
    spec.paths['/api/speech/synthesize'].post.responses[200].content[
      'audio/wav'
    ].schema.format,
  ).toBe('binary');
  for (const privateValue of [client, id, '/reload', '/plan', '39741'])
    expect(JSON.stringify(spec)).not.toContain(privateValue);
});
it('serves a self-contained reference without remote scripts', async () => {
  const res = await fetch(url + '/docs');
  expect(res.headers.get('content-type')).toContain('text/html');
  expect(res.headers.get('content-security-policy')).toContain(
    "default-src 'none'",
  );
  const page = await res.text();
  expect(page).toContain('href="/api/openapi.json"');
  expect(page).toContain('/api/home/lights/{id}');
  expect(page).not.toContain('<script');
});
beforeAll(async () => {
  vi.stubEnv('ASSISTANT_OPERATOR_KEY_FILE', undefined);
  vi.spyOn(console, 'info').mockImplementation((message) => logs.push(message));
  app = await startApi(true);
  url = (await app.getUrl()) + '/api';
});
async function startApi(enabled: boolean) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Settings)
    .useValue(new Settings({}))
    .overrideProvider(HOME_CONFIG)
    .useValue(enabled ? { client, approved: new Set([id]) } : null)
    .overrideProvider(HOME)
    .useValue({ health, readLight })
    .overrideProvider(LANGUAGE_MODEL)
    .useValue({
      health: async () => ({ status: 'disabled', readiness: 'disabled' }),
    })
    .overrideProvider(RECOGNIZER)
    .useValue({ health: async () => 'unavailable' })
    .overrideProvider(SYNTHESIZER)
    .useValue({ health: async () => 'ready' })
    .compile();
  const server = module.createNestApplication<NestExpressApplication>();
  configureHttp(server);
  await server.listen(0, '127.0.0.1');
  return server;
}
it('disables home access by default even for a well-formed bearer key', async () => {
  const server = await startApi(false);
  try {
    const res = await fetch((await server.getUrl()) + '/api/home/health', {
      headers,
    });
    expect(res.status).toBe(401);
  } finally {
    await server.close();
  }
});
afterAll(async () => {
  await app.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it('separates liveness from dependency failures and correlates sanitized logs', async () => {
  const res = await fetch(url + '/health');
  expect(await res.json()).toEqual({ status: 'ok' });
  const requestId = res.headers.get('x-request-id');
  expect(requestId).toBeTruthy();
  expect(logs.some((log) => JSON.parse(log).requestId === requestId)).toBe(
    true,
  );
  const deps = await fetch(url + '/health/dependencies');
  expect(await deps.json()).toEqual({
    inference: 'disabled',
    inferenceReadiness: 'disabled',
    recognition: 'unavailable',
    synthesis: 'ready',
  });
  expect(health).not.toHaveBeenCalled();
});
it('denies missing, invalid and unapproved credentials and rejects mutations', async () => {
  const path = url + '/home/lights/';
  for (const [route, authorization, status] of [
    [id, '', 401],
    [id, 'Bearer wrong', 401],
    ['switch.test', headers.authorization, 400],
    ['light.other', headers.authorization, 403],
  ] as const) {
    const res = await fetch(path + route, { headers: { authorization } });
    expect(res.status).toBe(status);
  }
  expect((await fetch(path + id, { method: 'POST', headers })).status).toBe(
    404,
  );
  expect(readLight).not.toHaveBeenCalled();
});
it('returns only approved state, maps failures and omits private data from logs', async () => {
  const value = {
    entityId: id,
    state: 'on',
    brightness: 50,
    area: 'Office',
  } as const;
  readLight
    .mockResolvedValueOnce(value)
    .mockRejectedValueOnce(Error('sensitive'));
  expect((await fetch(url + '/home/health', { headers })).status).toBe(200);
  const path = url + '/home/lights/' + id;
  expect(await (await fetch(path, { headers })).json()).toEqual(value);
  const failure = await fetch(path, { headers });
  expect(failure.status).toBe(503);
  expect(await failure.json()).toEqual({ error: 'unavailable' });
  for (const item of [client, 'sensitive', id])
    expect(logs.join('')).not.toContain(item);
});
it('redacts JSON syntax errors', async () => {
  const res = await fetch(url + '/inference/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{sensitive',
  });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: 'invalid_request' });
});
function pendingRead() {
  return new Promise<AbortSignal>((resolve) => {
    readLight.mockImplementationOnce(
      (_id, signal) =>
        new Promise<never>((_resolve, reject) => {
          signal.addEventListener(
            'abort',
            () => reject(new Error('cancelled')),
            { once: true },
          );
          resolve(signal);
        }),
    );
  });
}
it('cancels an in-flight provider request when the client leaves', async () => {
  const started = pendingRead();
  const controller = new AbortController();
  const pending = fetch(url + '/home/lights/' + id, {
    headers,
    signal: controller.signal,
  });
  const signal = await started;
  controller.abort();
  await expect(pending).rejects.toThrow();
  await vi.waitFor(() => expect(signal.aborted).toBe(true));
});
it('aborts pending Home Assistant work during graceful shutdown', async () => {
  const server = await startApi(true);
  const started = pendingRead();
  const pending = fetch((await server.getUrl()) + '/api/home/lights/' + id, {
    headers,
  });
  const signal = await started;
  await server.close();
  expect(signal.aborted).toBe(true);
  expect((await pending).status).toBe(503);
});
