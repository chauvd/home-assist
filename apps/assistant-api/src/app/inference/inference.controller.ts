import type { ClientRequest } from '../clients/client.controller';
import { ActionService } from '../agent/action.controller';
import {
  SATELLITE_LIGHTS,
  type SatelliteLights,
} from '../mcp/satellite-lights';
import { AccountStore, parseExchange } from '../persistence/account-store';
import { ApiOperation } from '../openapi/operations';
import type { ChatEvent } from '@home-assist/contracts';
import {
  Body,
  Controller,
  Get,
  Inject,
  Optional,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { once } from 'node:events';
import type { ServerResponse } from 'node:http';
import {
  InferenceError,
  type ChatContext,
  LANGUAGE_MODEL,
  type LanguageModel,
} from './language-model';

const statuses = {
  busy: 429,
  unavailable: 503,
  timeout: 504,
  invalid_response: 502,
  cancelled: 503,
};

@Controller('inference')
export class InferenceController {
  constructor(
    @Inject(LANGUAGE_MODEL) private readonly provider: LanguageModel,
    @Optional() @Inject(AccountStore) private readonly store?: AccountStore,
    @Optional()
    @Inject(SATELLITE_LIGHTS)
    private readonly lights?: SatelliteLights | null,
    @Optional() @Inject(ActionService) private readonly actions?: ActionService,
  ) {}

  // Descriptive only. Device endpoints still verify their own caller and target.
  private lighting(req: ClientRequest): ChatContext['lighting'] {
    if (!this.lights) return 'none';
    const scopes = req.clientIdentity?.scopes;
    if (scopes) {
      if (!scopes.includes('home.read')) return 'none';
      return this.actions?.supportsLightWrites && scopes.includes('home.write')
        ? 'control'
        : 'read';
    }
    if (process.env.ASSISTANT_BROWSER_LIGHTS !== 'true') return 'none';
    if (process.env.API_BIND_HOST !== 'assistant-ingress') return undefined;
    const control = req.homeGrant?.assignment.control ?? !req.homeGrant;
    return this.actions?.supportsLightWrites &&
      control &&
      process.env.ASSISTANT_BROWSER_LIGHT_WRITES === 'true'
      ? 'control'
      : 'read';
  }

  private async chatContext(
    req: ClientRequest,
    owner?: string,
  ): Promise<ChatContext> {
    const memory = owner ? await this.store?.context(owner) : undefined;
    return {
      system: memory?.system ?? '',
      history: memory?.history ?? [],
      lighting: this.lighting(req),
      retention: owner && this.store?.enabled ? 'account' : 'session',
    };
  }

  @ApiOperation('inferenceHealth')
  @Get('health')
  async health() {
    return this.provider.health();
  }

  @ApiOperation('chat')
  @Post('chat')
  async chat(
    @Req() req: ClientRequest,
    @Body() input: unknown,
    @Res() res: ServerResponse,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    const json = (status: number, body: object) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (
      !input ||
      typeof input !== 'object' ||
      !('message' in input) ||
      typeof input.message !== 'string' ||
      !input.message.trim() ||
      input.message.length > 4096 ||
      ('stream' in input && typeof input.stream !== 'boolean') ||
      ('purpose' in input && input.purpose !== 'speech-summary') ||
      Object.keys(input).some(
        (k) => !['message', 'stream', 'purpose', 'exchange'].includes(k),
      )
    ) {
      json(400, { error: 'invalid_request' });
      return;
    }
    const exchange = parseExchange(
      'exchange' in input ? input.exchange : undefined,
    );
    const stream = 'stream' in input && input.stream;
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once('close', cancel);
    const owner =
      'purpose' in input ? undefined : req.homeGrant?.assignment.userId;
    const start = performance.now();
    let completed = false;
    try {
      const context =
        'purpose' in input
          ? { purpose: 'speech-summary' as const, system: '', history: [] }
          : await this.chatContext(req, owner);
      let reply = '';
      for await (const text of this.provider.chat(
        input.message,
        client.signal,
        context,
      )) {
        if (client.signal.aborted) return;
        if (!stream || owner) {
          if (reply.length + text.length > 65536)
            throw new InferenceError('invalid_response');
          reply += text;
        }
        if (!stream) continue;
        if (!res.headersSent)
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        if (
          !res.write(
            JSON.stringify({ type: 'delta', text } satisfies ChatEvent) + '\n',
          )
        ) {
          await once(res, 'drain', {
            signal: AbortSignal.any([client.signal, AbortSignal.timeout(5000)]),
          });
        }
      }
      if (owner && !client.signal.aborted)
        await this.store?.record(owner, input.message, reply, exchange);
      completed = true;
      if (stream) res.end('{"type":"done"}\n');
      else json(200, { message: reply });
    } catch (error) {
      if (res.destroyed) return;
      const code = error instanceof InferenceError ? error.code : 'unavailable';
      if (res.headersSent)
        res.end(
          JSON.stringify({ type: 'error', error: code } satisfies ChatEvent) +
            '\n',
        );
      else json(statuses[code], { error: code });
    } finally {
      res.off('close', cancel);
      if (owner)
        await this.store?.audit(owner, String(res.getHeader('X-Request-Id')), {
          operation: 'chat',
          outcome: completed
            ? 'completed'
            : client.signal.aborted
              ? 'cancelled'
              : 'failed',
          elapsedMs: Math.round(performance.now() - start),
        });
      cancel();
    }
  }
}
