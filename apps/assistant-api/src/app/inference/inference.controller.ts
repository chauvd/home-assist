import type { ClientRequest } from '../clients/client.controller';
import { AccountStore } from '../persistence/account-store';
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
  ) {}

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
        (k) => !['message', 'stream', 'purpose'].includes(k),
      )
    ) {
      json(400, { error: 'invalid_request' });
      return;
    }
    const stream = 'stream' in input && input.stream;
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once('close', cancel);
    const owner =
      'purpose' in input ? undefined : req.homeGrant?.assignment.userId;
    const start = performance.now();
    let completed = false;
    try {
      const context = owner ? await this.store?.context(owner) : undefined;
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
        await this.store?.record(owner, input.message, reply);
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
