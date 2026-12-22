import {
  Body,
  Controller,
  Get,
  ForbiddenException,
  HttpCode,
  Injectable,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { stat, unlink } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ApiOperation } from '../openapi/operations';

const lifetime = 8 * 3600;
const cookie = 'assistant_session';
export function cookieValue(req: IncomingMessage) {
  return req.headers.cookie
    ?.split(';')
    .map((entry) => entry.trim())
    .find((value) => value.startsWith(cookie + '='))
    ?.slice(cookie.length + 1);
}
export function requireLocalBrowser(req: IncomingMessage) {
  const host = req.headers.host;
  if (
    !host ||
    !/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host) ||
    req.headers['sec-fetch-site'] !== 'same-origin' ||
    (req.method !== 'GET' &&
      req.headers.origin !== 'http://' + host &&
      req.headers.origin !== 'https://' + host)
  )
    throw new ForbiddenException();
}
function setCookie(
  res: ServerResponse,
  value: string,
  seconds: number,
  req: IncomingMessage,
) {
  res.setHeader(
    'Set-Cookie',
    cookie +
      '=' +
      value +
      '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
      seconds +
      (req.headers.origin?.startsWith('https:') ? '; Secure' : ''),
  );
}

@Injectable()
export class BrowserSessions {
  private readonly sessions = new Map<string, number>();
  readonly directory = join(homedir(), '.home-assist', 'pairing');
  async pair(code: unknown) {
    if (typeof code !== 'string' || !/^[a-f0-9]{32}$/.test(code))
      throw new UnauthorizedException();
    const path = join(
      this.directory,
      createHash('sha256').update(code).digest('hex'),
    );
    try {
      const { mtimeMs } = await stat(path);
      // Only the request that removes this ticket may issue a session.
      await unlink(path);
      const age = Date.now() - mtimeMs;
      if (age < 0 || age > 300000) throw new UnauthorizedException();
    } catch {
      throw new UnauthorizedException();
    }
    const token = randomBytes(32).toString('hex');
    for (const [id, expiry] of this.sessions)
      if (expiry <= Date.now()) this.sessions.delete(id);
    if (this.sessions.size >= 32)
      this.sessions.delete(this.sessions.keys().next().value ?? '');
    this.sessions.set(token, Date.now() + lifetime * 1000);
    return token;
  }
  valid(req: IncomingMessage) {
    const token = cookieValue(req);
    return !!token && (this.sessions.get(token) ?? 0) > Date.now();
  }
  logout(req: IncomingMessage) {
    this.sessions.delete(cookieValue(req) ?? '');
  }
}

@Controller('browser')
export class BrowserController {
  constructor(
    @Inject(BrowserSessions) private readonly sessions: BrowserSessions,
  ) {}
  @Get('session')
  @ApiOperation('browserSession')
  session(@Req() req: IncomingMessage) {
    requireLocalBrowser(req);
    if (req.headers.authorization || !this.sessions.valid(req))
      throw new UnauthorizedException();
    return { status: 'paired' };
  }
  @Post('pair')
  @ApiOperation('pairBrowser')
  @HttpCode(200)
  async pair(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
    @Body() input: unknown,
  ) {
    requireLocalBrowser(req);
    if (
      !input ||
      typeof input !== 'object' ||
      !('code' in input) ||
      Object.keys(input).length !== 1
    )
      throw new UnauthorizedException();
    const token = await this.sessions.pair(input.code);
    this.sessions.logout(req);
    setCookie(res, token, lifetime, req);
    return { status: 'paired' };
  }
  @Post('logout')
  @ApiOperation('logoutBrowser')
  @HttpCode(200)
  logout(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    requireLocalBrowser(req);
    this.sessions.logout(req);
    setCookie(res, '', 0, req);
    return { status: 'signed_out' };
  }
}
