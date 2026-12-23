import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ApiError } from '@home-assist/contracts';
import { maxWaveBytes } from './speech/wave';

const codes: Record<number, string> = {
  400: 'invalid_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'duplicate_turn',
  413: 'too_large',
  415: 'unsupported_media',
  429: 'busy',
  502: 'invalid_response',
  503: 'unavailable',
  504: 'timeout',
};
const allowed = new Set([
  ...Object.values(codes),
  'invalid_audio',
  'invalid_text',
  'cancelled',
  'no_speech',
  'language_mismatch',
]);

@Catch()
class ApiExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<ServerResponse>();
    if (res.destroyed) return;
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const payload = error instanceof HttpException ? error.getResponse() : null;
    const code =
      payload && typeof payload === 'object' && 'error' in payload
        ? payload.error
        : null;
    const body: ApiError = {
      error:
        typeof code === 'string' && allowed.has(code)
          ? code
          : (codes[status] ?? 'internal_error'),
    };
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  }
}

export const apiPrefix = 'api';
export function configureHttp(app: NestExpressApplication) {
  app.setGlobalPrefix(apiPrefix);
  app.use((_req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const requestId = randomUUID();
    const start = performance.now();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.once('close', () =>
      console.info(
        JSON.stringify({
          event: 'http.request',
          requestId,
          status: res.writableFinished ? res.statusCode : 499,
          durationMs: Math.round(performance.now() - start),
        }),
      ),
    );
    next();
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useBodyParser('raw', {
    type: 'audio/wav',
    limit: maxWaveBytes,
    inflate: false,
  });
}
