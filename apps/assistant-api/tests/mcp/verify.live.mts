import { createHash, randomBytes } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { it } from 'vitest';
import { AgentController } from '../../src/app/agent/agent.controller';
import { AgentService } from '../../src/app/agent/agent.service';
import { clientId } from '../../src/app/clients/registry';
import { HOME, record, invalid } from '../../src/app/home/home';
import { HOME_CONFIG, lightId } from '../../src/app/home/home.config';
import { HomeService, ClientGuard } from '../../src/app/home/home.module';
import { HomeRest } from '../../src/app/home/rest';
import { connectionOrigin } from '../../src/app/home/origin';
import { configureHttp } from '../../src/app/http';
import { LANGUAGE_MODEL } from '../../src/app/inference/language-model';
import { haosRead } from '../../src/app/mcp/haos';
import { createMcpLightReader } from '../../src/app/mcp/http.mts';
import { VerificationGuard } from '../../src/app/mcp/verification.guard';

class Reference extends HomeRest {
  async snapshot(id: string) {
    const row = await this.get('states/' + id, AbortSignal.timeout(5000));
    if (
      row.entity_id !== id ||
      !record(row.attributes) ||
      typeof row.attributes.friendly_name !== 'string' ||
      (row.state !== 'on' && row.state !== 'off')
    )
      return invalid();
    return { label: row.attributes.friendly_name, state: row.state };
  }
}

it('compares a single authorized agent read with HAOS REST', async () => {
  let stage = 'configuration';
  let api: NestExpressApplication | undefined;
  let grant: VerificationGuard | undefined;
  try {
    const {
      HOME_ASSISTANT_TOKEN_FILE: file,
      HOME_ASSISTANT_URL: url,
      HOME_ASSISTANT_APPROVED_LIGHTS: id,
    } = process.env;
    if (
      !file ||
      !isAbsolute(file) ||
      !id ||
      !lightId.test(id) ||
      !url?.startsWith('http://')
    )
      return invalid();
    const origin = await connectionOrigin(url, AbortSignal.timeout(5000));
    const info = await lstat(file);
    if (!info.isFile() || info.size > 8194) return invalid();
    const token = (await readFile(file, 'utf8')).trim();
    if (!/^[-A-Za-z0-9._~]{32,8192}$/.test(token)) return invalid();
    stage = 'REST reference';
    const reference = await new Reference({ origin, token }).snapshot(id);
    stage = 'isolated API';
    const key = 'sat_' + randomBytes(32).toString('hex');
    const verifier = JSON.stringify({
      version: 1,
      id: clientId,
      hash: createHash('sha256').update(key).digest('hex'),
      scopes: [],
      revoked: false,
    });
    grant = new VerificationGuard(() => verifier, id);
    const reader = createMcpLightReader(
      { endpoint: origin + '/api/mcp', bearer: token },
      id,
      haosRead(id, reference.label),
    );
    const module = await Test.createTestingModule({
      controllers: [AgentController],
      providers: [
        AgentService,
        HomeService,
        ClientGuard,
        { provide: HOME_CONFIG, useValue: { approved: new Set([id]) } },
        { provide: HOME, useValue: reader },
        { provide: LANGUAGE_MODEL, useValue: { chat: invalid } },
      ],
    })
      .overrideGuard(ClientGuard)
      .useValue(grant)
      .compile();
    api = module.createNestApplication<NestExpressApplication>();
    configureHttp(api);
    await api.listen(0, '127.0.0.1');
    stage = 'agent MCP read';
    grant.grantOnce();
    const response = await fetch((await api.getUrl()) + '/api/agent', {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: 'status of ' + id }),
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) return invalid();
    stage = 'independent comparison';
    const answer: unknown = await response.json();
    if (
      !record(answer) ||
      answer.kind !== 'lights.state' ||
      !record(answer.light) ||
      answer.light.entityId !== id ||
      answer.light.state !== reference.state
    )
      return invalid();
  } catch {
    throw Error('Verification failed during ' + stage);
  } finally {
    grant?.revoke();
    await api?.close();
  }
}, 20000);
