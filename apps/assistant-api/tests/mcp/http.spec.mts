import { createHash, randomBytes } from 'node:crypto';
import { VerificationGuard } from '../../src/app/mcp/verification.guard';
import { clientId } from '../../src/app/clients/registry';
import { expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AgentController } from '../../src/app/agent/agent.controller';
import { AgentService } from '../../src/app/agent/agent.service';
import { HomeService, ClientGuard } from '../../src/app/home/home.module';
import { HOME_CONFIG } from '../../src/app/home/home.config';
import { HOME } from '../../src/app/home/home';
import { LANGUAGE_MODEL } from '../../src/app/inference/language-model';
import { configureHttp } from '../../src/app/http';
import {
  createMcpLightReader,
  inspectMcpCatalog,
  type ReviewedRead,
} from '../../src/app/mcp/http.mts';
import { readLight } from './client.mts';
import { startLampServer } from './http-server.mts';

const id = 'light.demo_desk';
it('inspects the catalog without invoking any tool', async () => {
  const server = await startLampServer();
  try {
    const tools = await inspectMcpCatalog(
      server.connection,
      AbortSignal.timeout(5000),
    );
    expect(tools).toMatchObject([
      {
        name: 'read_light',
        readOnlyHint: true,
        inputSchema: { type: 'object' },
      },
    ]);
    expect(server.methods).toContain('tools/list');
    expect(server.methods).not.toContain('tools/call');
  } finally {
    await server.close();
  }
});
const binding: ReviewedRead = (client, entityId, signal) =>
  readLight(client, { tool: 'lights.state', arguments: { entityId } }, signal);

it.each(['reader', 'simulated satellite'])(
  'checks the %s before HTTP discovery and rediscovery',
  async (caller) => {
    const server = await startLampServer();
    const satellite = caller === 'simulated satellite';
    const key = (satellite ? 'sat_' : '') + randomBytes(32).toString('hex');
    const record = {
      version: 1,
      id: clientId,
      hash: createHash('sha256').update(key).digest('hex'),
      scopes: ['chat'],
      revoked: false,
    };
    const grant = new VerificationGuard(() => JSON.stringify(record), id);
    const chat = vi.fn(async function* () {
      yield 'online';
    });
    let stopped = false;
    const logs = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    let api: NestExpressApplication | undefined;
    try {
      const builder = Test.createTestingModule({
        controllers: [AgentController],
        providers: [
          AgentService,
          HomeService,
          ClientGuard,
          {
            provide: HOME_CONFIG,
            useValue: {
              client: satellite ? randomBytes(32).toString('hex') : key,
              approved: new Set([id]),
            },
          },
          {
            provide: HOME,
            useValue: createMcpLightReader(server.connection, id, binding),
          },
          { provide: LANGUAGE_MODEL, useValue: { chat } },
        ],
      });
      if (satellite) builder.overrideGuard(ClientGuard).useValue(grant);
      const module = await builder.compile();
      api = module.createNestApplication<NestExpressApplication>();
      configureHttp(api);
      await api.listen(0, '127.0.0.1');
      const endpoint = (await api.getUrl()) + '/api/agent';
      const post = (body: unknown, token = key) =>
        fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(6000),
        });
      const send = (target: string, token = key) =>
        post({ message: 'status of ' + target }, token);
      expect((await send(id, 'wrong')).status).toBe(satellite ? 403 : 401);
      if (satellite) {
        expect((await send(id)).status).toBe(403);
        grant.grantOnce();
      }
      expect((await send('light.other')).status).toBe(403);
      expect(server.methods).toEqual([]);
      for (let i = 0; i < 2; i++) {
        if (satellite && i > 0) {
          expect((await send(id)).status).toBe(403);
          grant.grantOnce();
        }
        const response = await send(id);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
          kind: 'lights.state',
          light: { entityId: id, state: 'on', area: null, brightness: null },
        });
      }
      expect(server.methods.filter((m) => m === 'tools/list')).toHaveLength(2);
      expect(server.methods.filter((m) => m === 'tools/call')).toHaveLength(2);
      expect(chat).not.toHaveBeenCalled();
      if (satellite) {
        const methods = [...server.methods];
        grant.grantOnce();
        grant.revoke();
        expect((await send(id)).status).toBe(403);
        grant.grantOnce();
        record.revoked = true;
        expect((await send(id)).status).toBe(403);
        record.revoked = false;
        expect((await send(id)).status).toBe(403);
        grant.grantOnce();
        const clock = vi
          .spyOn(performance, 'now')
          .mockReturnValue(performance.now() + 61000);
        try {
          expect((await send(id)).status).toBe(403);
        } finally {
          clock.mockRestore();
        }
        grant.grantOnce();
        expect((await post({ message: 'list lights' })).status).toBe(403);
        expect((await post({ mode: 'chat', message: 'hello' })).status).toBe(
          403,
        );
        expect((await post({ message: 'where is ' + id })).status).toBe(403);
        record.hash = createHash('sha256').update('rotated').digest('hex');
        expect((await send(id)).status).toBe(403);
        expect(server.methods).toEqual(methods);
        return;
      }
      await server.close();
      stopped = true;
      const unavailable = await send(id);
      expect(unavailable.status).toBe(503);
      expect(await unavailable.text()).not.toContain(id);
      const answer = await post({ mode: 'chat', message: 'hello' });
      expect(answer.status).toBe(200);
      expect(await answer.json()).toMatchObject({ kind: 'chat' });
      expect(chat).toHaveBeenCalledTimes(1);
      const records = JSON.stringify(logs.mock.calls);
      for (const value of [key, server.connection.bearer, id])
        expect(records.includes(value)).toBe(false);
    } finally {
      await api?.close();
      logs.mockRestore();
      if (!stopped) await server.close();
    }
  },
  15000,
);

it('rejects a wrong MCP credential, an unapproved entity and cancellation', async () => {
  const server = await startLampServer();
  try {
    const reader = createMcpLightReader(
      { ...server.connection, bearer: randomBytes(32).toString('hex') },
      id,
      binding,
    );
    await expect(
      reader.readLight(id, AbortSignal.timeout(5000)),
    ).rejects.toThrow('unavailable');
    await expect(
      reader.readLight('light.other', AbortSignal.timeout(5000)),
    ).rejects.toThrow('denied');
    await expect(reader.readLight(id, AbortSignal.abort())).rejects.toThrow();
    expect(server.methods).toEqual([]);
  } finally {
    await server.close();
  }
}, 10000);

it.each([
  'http://192.169.1.5:8123/api/mcp',
  'http://ha.local/api/mcp/assist',
  'http://ha.example.com/api/mcp',
  'http://127.0.0.1:8123/api/mcp/assist',
  'http://127.0.0.1:8123/api/mcp?key=abc',
  'http://a@127.0.0.1:8123/api/mcp',
])('refuses an unapproved address %s', (endpoint) => {
  expect(() =>
    createMcpLightReader(
      { endpoint, bearer: randomBytes(32).toString('hex') },
      id,
      binding,
    ),
  ).toThrow();
});

it('bounds the LAN response stream and never follows a redirect', async () => {
  const reader = createMcpLightReader(
    {
      endpoint: 'http://192.168.1.5:8123/api/mcp',
      bearer: randomBytes(32).toString('hex'),
    },
    id,
    binding,
  );
  const send = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    throw Error('Unexpected extra request');
  });
  try {
    send.mockResolvedValueOnce(
      new Response('x'.repeat(256 * 1024 + 1), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      reader.readLight(id, AbortSignal.timeout(5000)),
    ).rejects.toThrow('unavailable');
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(send.mock.calls[0][0])).toBe(
      'http://192.168.1.5:8123/api/mcp',
    );
    expect(send.mock.calls[0][1]?.redirect).toBe('error');
  } finally {
    send.mockRestore();
  }
});

it.each(['timeout', 'shutdown', 'cancel'])(
  'aborts stalled MCP discovery on %s',
  async (reason) => {
    const reader = createMcpLightReader(
      {
        endpoint: 'http://127.0.0.1:8123/api/mcp',
        bearer: randomBytes(32).toString('hex'),
      },
      id,
      binding,
    );
    const client = new AbortController();
    const deadline = new AbortController();
    const home = new HomeService(
      {
        origin: 'https://example.invalid',
        token: '',
        client: '',
        approved: new Set([id]),
        writer: undefined,
      },
      { ...reader, health: vi.fn(), listAreas: vi.fn() },
    );
    const timer = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValueOnce(deadline.signal);
    const send = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (_url, init) => {
        if (reason === 'timeout') deadline.abort();
        else if (reason === 'shutdown') home.onModuleDestroy();
        else client.abort();
        init?.signal?.throwIfAborted();
        throw Error('Request signal missing');
      });
    try {
      await expect(home.read(id, client.signal)).rejects.toMatchObject({
        status: reason === 'timeout' ? 504 : 503,
      });
      expect(timer).toHaveBeenCalledWith(5000);
      expect(send.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      timer.mockRestore();
      send.mockRestore();
    }
  },
);
