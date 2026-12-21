import { ApiOperation } from '../openapi/operations';
import type { ChatEvent } from '@home-assist/contracts';
import { Body, Controller, Get, Inject, Post, Res } from '@nestjs/common';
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
  ) {}

  @ApiOperation('inferenceHealth')
  @Get('health')
  async health() {
    return { status: await this.provider.health() };
  }

  @ApiOperation('chat')
  @Post('chat')
  async chat(@Body() input: unknown, @Res() res: ServerResponse) {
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
      Object.keys(input).some((k) => k !== 'message' && k !== 'stream')
    ) {
      json(400, { error: 'invalid_request' });
      return;
    }
    const stream = 'stream' in input && input.stream;
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once('close', cancel);
    try {
      let reply = '';
      for await (const text of this.provider.chat(
        input.message,
        client.signal,
      )) {
        if (client.signal.aborted) return;
        if (!stream) {
          reply += text;
          continue;
        }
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
      cancel();
    }
  }
}
