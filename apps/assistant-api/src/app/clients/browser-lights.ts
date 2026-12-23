import {
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import {
  type BrowserSessions,
  cookieValue,
  requireLocalBrowser,
} from './browser';

// The web API owns pairing and sign-out. Verify the opaque session on the
// configured loopback port without trusting a destination supplied by the caller.
export async function browserLightIdentity(
  req: IncomingMessage,
  signal: AbortSignal,
  sessions: BrowserSessions,
) {
  requireLocalBrowser(req);
  const integrated = process.env.API_BIND_HOST === 'assistant-ingress';
  const port = process.env.ASSISTANT_BROWSER_PORT ?? '4200';
  if (
    process.env.ASSISTANT_BROWSER_LIGHTS !== 'true' ||
    (!integrated && process.env.API_BIND_HOST !== '127.0.0.1') ||
    !/^[1-9]\d{0,4}$/.test(port) ||
    Number(port) > 65535 ||
    !['localhost:' + port, '127.0.0.1:' + port].includes(
      req.headers.host ?? '',
    ) ||
    req.headers.authorization
  )
    throw new ForbiddenException();
  const cookie = cookieValue(req);
  if (!cookie || !/^[a-f0-9]{64}$/.test(cookie))
    throw new UnauthorizedException();
  const writes = process.env.ASSISTANT_BROWSER_LIGHT_WRITES === 'true';
  async function stillAuthorized() {
    if (
      process.env.ASSISTANT_BROWSER_LIGHTS !== 'true' ||
      (writes && process.env.ASSISTANT_BROWSER_LIGHT_WRITES !== 'true')
    )
      return false;
    if (integrated) return sessions.authorized(req);
    try {
      const check = await fetch(
        'http://127.0.0.1:' + port + '/api/browser/session',
        {
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
          headers: {
            cookie: 'assistant_session=' + cookie,
            'sec-fetch-site': 'same-origin',
          },
        },
      );
      if (check.status === 401 || check.status === 403) return false;
      if (
        !check.ok ||
        !check.headers.get('content-type')?.startsWith('application/json')
      )
        throw Error();
      const result: unknown = await check.json();
      return (
        !!result &&
        typeof result === 'object' &&
        'status' in result &&
        result.status === 'paired' &&
        !('roomBound' in result) &&
        !('homeAuthenticated' in result)
      );
    } catch {
      throw new ServiceUnavailableException();
    }
  }
  if (!(await stillAuthorized())) throw new UnauthorizedException();
  const grant = integrated ? sessions.grant(req) : undefined;
  const device = grant?.assignment;
  return {
    id: device ? 'browser-' + device.id : 'browser',
    owner: device?.userId,
    homeToken: grant?.token,
    revision: createHash('sha256')
      .update(cookie)
      .update(writes ? 'write' : 'read')
      .digest('hex'),
    scopes:
      writes && (!device || device.control)
        ? (['home.read', 'home.write'] as const)
        : (['home.read'] as const),
    stillAuthorized,
  };
}
