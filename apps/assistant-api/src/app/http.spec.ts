import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  utimesSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { provision, keyName, registryName } from './clients/registry';
import { createHash } from 'node:crypto';
import { BrowserSessions } from './clients/browser';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { configureHttp } from './http';
import { operations } from './openapi/operations';
import { Settings } from './configuration/settings';
import { HOME_CONFIG } from './home/home.config';
import { HOME, type HomeProvider } from './home/home';
import { LANGUAGE_MODEL } from './inference/language-model';
import { RECOGNIZER, SYNTHESIZER } from './speech/speech';

import { writeWave } from './speech/wave';
const sample = writeWave(Buffer.alloc(3200), 16000);
const transcribe = vi.fn(async () => 'Turn on the desk light');
const synthesize = vi.fn(async () => sample);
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
  expect(spec.paths['/api/satellite/turns'].post.security).toEqual([
    { satellite: [] },
  ]);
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
    .useValue({ transcribe, health: async () => 'unavailable' })
    .overrideProvider(SYNTHESIZER)
    .useValue({ synthesize, health: async () => 'ready' })
    .compile();
  const server = module.createNestApplication<NestExpressApplication>();
  configureHttp(server);
  await server.listen(0, '127.0.0.1');
  return server;
}
it('checks each speech permission independently of household grants', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'speech-scopes-'));
  try {
    vi.stubEnv('ASSISTANT_CLIENT_REGISTRY', dir);
    provision(dir, dir, 'ensure');
    const key = readFileSync(join(dir, keyName), 'utf8');
    const file = join(dir, registryName);
    const record = JSON.parse(readFileSync(file, 'utf8'));
    function grant(...scopes: string[]) {
      writeFileSync(
        file,
        JSON.stringify({ ...record, scopes: ['identity', ...scopes] }),
      );
    }
    async function post(path: string, body: string | Buffer) {
      const response = await fetch(url + path, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + key,
          'Content-Type':
            typeof body === 'string' ? 'application/json' : 'audio/wav',
        },
        body: typeof body === 'string' ? body : new Uint8Array(body),
      });
      return response;
    }
    const recognize = () => post('/speech/transcribe', sample);
    const speak = () =>
      post('/speech/synthesize', JSON.stringify({ text: 'Test reply' }));
    transcribe.mockClear();
    synthesize.mockClear();
    grant('home.read', 'home.write');
    expect((await recognize()).status).toBe(403);
    expect((await speak()).status).toBe(403);
    expect(transcribe).not.toHaveBeenCalled();
    expect(synthesize).not.toHaveBeenCalled();
    grant('speech.recognition');
    expect((await speak()).status).toBe(403);
    const result = await recognize();
    expect(result.status).toBe(200);
    const transcript = await result.json();
    expect(transcript.text).toBe('Turn on the desk light');
    grant('speech.recognition', 'speech.synthesis', 'chat');
    for (const message of ['List lights', transcript.text]) {
      expect(
        (
          await post(
            '/satellite/turns',
            JSON.stringify({ sessionId: randomUUID(), message }),
          )
        ).status,
      ).toBe(403);
    }
    grant('speech.synthesis');
    expect((await recognize()).status).toBe(403);
    const reply = await speak();
    expect(reply.status).toBe(200);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await reply.arrayBuffer())).toEqual(sample);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(synthesize).toHaveBeenCalledTimes(1);
  } finally {
    vi.stubEnv('ASSISTANT_CLIENT_REGISTRY', undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});
it('isolates satellite identity, scope changes and revocation from household authentication', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'satellite-http-'));
  const endpoint = url + '/clients/me';
  try {
    vi.stubEnv('ASSISTANT_CLIENT_REGISTRY', dir);
    provision(dir, dir, 'ensure');
    const key = readFileSync(join(dir, keyName), 'utf8');
    const request = (path = endpoint) =>
      fetch(path, { headers: { authorization: 'Bearer ' + key } });
    expect((await fetch(endpoint)).status).toBe(401);
    expect((await fetch(endpoint, { headers })).status).toBe(401);
    expect((await request(url + '/home/health')).status).toBe(401);
    expect((await request(url + '/health/dependencies')).status).toBe(200);
    const me = await request();
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({
      id: 'workstation',
      scopes: [
        'identity',
        'diagnostics',
        'chat',
        'speech.recognition',
        'speech.synthesis',
      ],
    });
    const file = join(dir, registryName);
    const record = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...record, scopes: [] }));
    expect((await request()).status).toBe(403);
    expect((await request(url + '/inference/health')).status).toBe(403);
    for (const route of [
      '/speech/transcribe',
      '/speech/synthesize',
      '/inference/chat',
    ]) {
      expect(
        (
          await fetch(url + route, {
            method: 'POST',
            headers: { authorization: 'Bearer ' + key },
          })
        ).status,
      ).toBe(403);
    }
    provision(dir, dir, 'revoke');
    expect((await request()).status).toBe(401);
    writeFileSync(file, '{}');
    expect((await request()).status).toBe(503);
    expect(logs.some((line) => line.includes(key))).toBe(false);
  } finally {
    vi.stubEnv('ASSISTANT_CLIENT_REGISTRY', undefined);
    rmSync(dir, { recursive: true, force: true });
  }
});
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
  expect((await fetch(url + '/health/dependencies')).status).toBe(401);
});
it('pairs once, restricts browser sessions to the local origin and revokes on logout', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'pair-'));
  const sessions = app.get(BrowserSessions);
  const original = sessions.directory;
  Object.assign(sessions, { directory });
  try {
    const code = randomBytes(16).toString('hex');
    writeFileSync(
      join(directory, createHash('sha256').update(code).digest('hex')),
      '',
    );
    const browser = {
      'sec-fetch-site': 'same-origin',
      origin: new URL(url).origin,
      'Content-Type': 'application/json',
    };
    const pair = () =>
      fetch(url + '/browser/pair', {
        method: 'POST',
        headers: browser,
        body: JSON.stringify({ code }),
      });
    const ticket = join(
      directory,
      createHash('sha256').update(code).digest('hex'),
    );
    const clock = vi.spyOn(Date, 'now');
    try {
      clock.mockReturnValue(Date.now() + 301000);
      expect((await pair()).status).toBe(401);
    } finally {
      clock.mockRestore();
    }
    writeFileSync(ticket, '');
    // Avoid comparing a just-written fractional filesystem timestamp to a rounded clock.
    const issued = new Date(Date.now() - 1000);
    utimesSync(ticket, issued, issued);
    const paired = await pair();
    expect(paired.status).toBe(200);
    expect((await pair()).status).toBe(401);
    const value = paired.headers.get('set-cookie') ?? '';
    expect(value.includes('HttpOnly; SameSite=Strict')).toBe(true);
    const h = { ...browser, cookie: value.split(';')[0] };
    const get = () => fetch(url + '/health/dependencies', { headers: h });
    expect(
      (
        await fetch(url + '/health/dependencies', {
          headers: { ...h, 'sec-fetch-site': 'cross-site' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await fetch(url + '/speech/transcribe', { method: 'POST', headers: h }))
        .status,
    ).toBe(403);
    expect((await fetch(url + '/clients/me', { headers: h })).status).toBe(403);
    expect(
      (await fetch(url + '/satellite/turns', { method: 'POST', headers: h }))
        .status,
    ).toBe(403);
    expect((await fetch(url + '/home/health', { headers: h })).status).toBe(
      401,
    );
    expect(
      (
        await fetch(url + '/inference/chat', {
          method: 'POST',
          headers: h,
          body: '{}',
        })
      ).status,
    ).toBe(400);
    writeFileSync(ticket, '');
    utimesSync(ticket, issued, issued);
    const voicePair = await fetch(url + '/browser/pair', {
      method: 'POST',
      headers: browser,
      body: JSON.stringify({ code, speech: true }),
    });
    expect(voicePair.status).toBe(200);
    const voiceHeaders = {
      ...browser,
      cookie: voicePair.headers.get('set-cookie')?.split(';')[0] ?? '',
    };
    expect(
      await (
        await fetch(url + '/browser/session', { headers: voiceHeaders })
      ).json(),
    ).toMatchObject({ speech: true });
    const speak = (headers: Record<string, string>) =>
      fetch(url + '/speech/synthesize', {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: 'Test' }),
      });
    expect((await speak(h)).status).toBe(403);
    expect(
      (await speak({ ...voiceHeaders, 'sec-fetch-site': 'cross-site' })).status,
    ).toBe(403);
    expect((await speak(voiceHeaders)).status).toBe(200);
    expect(
      (
        await fetch(url + '/speech/transcribe', {
          method: 'POST',
          headers: { ...voiceHeaders, 'Content-Type': 'audio/wav' },
          body: new Uint8Array(sample),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await fetch(url + '/satellite/turns', {
          method: 'POST',
          headers: voiceHeaders,
        })
      ).status,
    ).toBe(403);
    await fetch(url + '/browser/logout', {
      method: 'POST',
      headers: voiceHeaders,
    });
    expect((await speak(voiceHeaders)).status).toBe(401);
    const expiry = vi.spyOn(Date, 'now');
    try {
      expiry.mockReturnValue(Date.now() + 8 * 3600 * 1000 + 1000);
      expect((await get()).status).toBe(401);
    } finally {
      expiry.mockRestore();
    }
    const deps = await get();
    expect(
      (await fetch(url + '/browser/logout', { method: 'POST', headers: h }))
        .status,
    ).toBe(200);
    expect((await get()).status).toBe(401);
    expect(
      logs.some((line) => line.includes(code) || line.includes(h.cookie)),
    ).toBe(false);
    expect(await deps.json()).toEqual({
      inference: 'disabled',
      inferenceReadiness: 'disabled',
      recognition: 'unavailable',
      synthesis: 'ready',
    });
    expect(health).not.toHaveBeenCalled();
  } finally {
    Object.assign(sessions, { directory: original });
    rmSync(directory, { recursive: true, force: true });
  }
});
it('requires a client for chat, model checks and speech', async () => {
  for (const route of [
    '/inference/chat',
    '/inference/health',
    '/speech/transcribe',
    '/speech/synthesize',
  ]) {
    expect(
      (
        await fetch(url + route, {
          method: route.endsWith('health') ? 'GET' : 'POST',
        })
      ).status,
    ).toBe(401);
  }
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
