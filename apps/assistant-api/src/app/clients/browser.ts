import { HomeAuth, claimTurn, type HomeGrant } from './home-auth';
import {
  Body,
  BadRequestException,
  Controller,
  Query,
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

function appOrigin(req: IncomingMessage) {
  const host = req.headers.host;
  const port = process.env.ASSISTANT_BROWSER_PORT ?? '4200';
  if (!host || !['127.0.0.1:' + port, 'localhost:' + port].includes(host))
    throw new ForbiddenException();
  return 'http://' + host + '/';
}
@Injectable()
export class BrowserSessions {
  constructor(@Inject(HomeAuth) private readonly auth: HomeAuth) {}
  private readonly sessions = new Map<
    string,
    {
      expiry: number;
      speech: boolean;
      grant?: HomeGrant;
      turns: Set<string>;
    }
  >();
  readonly directory = join(homedir(), '.home-assist', 'pairing');
  async pair(code: unknown, speech = false) {
    if (typeof code !== 'string' || !/^[a-f0-9]{32}$/.test(code))
      throw new UnauthorizedException();
    const path = join(
      this.directory,
      createHash('sha256').update(code).digest('hex'),
    );
    if (this.auth.enabled) throw new ForbiddenException();
    try {
      const { mtimeMs, size } = await stat(path);
      // Only the request that removes this ticket may issue a session.
      if (size !== 0) throw new UnauthorizedException();
      await unlink(path);
      const age = Date.now() - mtimeMs;
      if (age < 0 || age > 300000) throw new UnauthorizedException();
    } catch {
      throw new UnauthorizedException();
    }
    return this.issue(speech);
  }
  issue(speech: boolean, grant?: HomeGrant) {
    if (this.auth.enabled !== !!grant) throw new UnauthorizedException();
    const token = randomBytes(32).toString('hex');
    for (const [id, { expiry }] of this.sessions)
      if (expiry <= Date.now()) this.sessions.delete(id);
    if (this.sessions.size >= 32)
      this.sessions.delete(this.sessions.keys().next().value ?? '');
    this.sessions.set(token, {
      expiry: Date.now() + lifetime * 1000,
      speech,
      grant,
      turns: new Set(),
    });
    return token;
  }
  grant(req: IncomingMessage) {
    return this.sessions.get(cookieValue(req) ?? '')?.grant;
  }
  claim(req: IncomingMessage) {
    const session = this.sessions.get(cookieValue(req) ?? '');
    const turn = req.headers['x-turn-id'];
    if (this.auth.enabled && !session?.grant) throw new UnauthorizedException();
    const voice = req.headers['x-voice-turn'];
    if (voice !== undefined && voice !== '1') throw new BadRequestException();
    if (session && (session.grant || turn !== undefined))
      claimTurn(session.turns, turn);
  }
  valid(req: IncomingMessage) {
    const token = cookieValue(req);
    return !!token && (this.sessions.get(token)?.expiry ?? 0) > Date.now();
  }
  async authorized(req: IncomingMessage) {
    if (!this.valid(req)) return false;
    const grant = this.grant(req);
    if (!grant) return !this.auth.enabled;
    try {
      await this.auth.verify(grant);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        this.sessions.delete(cookieValue(req) ?? '');
        return false;
      }
      throw error;
    }
    return this.valid(req);
  }
  speech(req: IncomingMessage) {
    return (
      this.valid(req) &&
      this.sessions.get(cookieValue(req) ?? '')?.speech === true
    );
  }
  async logout(req: IncomingMessage) {
    const refresh = this.grant(req)?.refresh;
    this.sessions.delete(cookieValue(req) ?? '');
    if (refresh) await this.auth.revoke(refresh);
  }
}

@Controller('browser')
export class BrowserController {
  constructor(
    @Inject(BrowserSessions) private readonly sessions: BrowserSessions,
    @Inject(HomeAuth) private readonly auth: HomeAuth,
  ) {}
  @Get('auth')
  @ApiOperation('browserAuth')
  mode(@Req() req: IncomingMessage) {
    requireLocalBrowser(req);
    return { mode: this.auth.enabled ? 'home-assistant' : 'local' };
  }
  @Post('login')
  @HttpCode(200)
  @ApiOperation('browserLogin')
  login(
    @Req() req: IncomingMessage,
    @Body() input: unknown,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    requireLocalBrowser(req);
    const { state, url } = this.auth.start(appOrigin(req), input);
    res.setHeader(
      'Set-Cookie',
      'assistant_login=' +
        state +
        '; Path=/api/browser/callback; HttpOnly; SameSite=Lax; Max-Age=300',
    );
    return { url };
  }
  @Get('callback')
  @ApiOperation('browserCallback')
  async callback(
    @Req() req: IncomingMessage,
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Res() res: ServerResponse,
  ) {
    const client = appOrigin(req);
    res.setHeader('Referrer-Policy', 'no-referrer');
    let next = '/?login=failed';
    const clear =
      'assistant_login=; Path=/api/browser/callback; HttpOnly; SameSite=Lax; Max-Age=0';
    try {
      if (
        typeof state !== 'string' ||
        !/^[a-f0-9]{64}$/.test(state) ||
        typeof code !== 'string' ||
        !req.headers.cookie
          ?.split(';')
          .some((c) => c.trim() === 'assistant_login=' + state)
      )
        throw new UnauthorizedException();
      const { grant, speech, satellite } = await this.auth.finish(
        client,
        state,
        code,
      );
      await this.sessions.logout(req);
      const token = this.sessions.issue(speech, grant);
      setCookie(res, token, lifetime, req);
      next = satellite ? '/satellite' : '/assistant';
    } catch {
      // Never forward an authorization code or provider error to the UI.
    }
    res.appendHeader('Set-Cookie', clear);
    res.writeHead(303, { Location: next });
    res.end();
  }
  @Get('session')
  @ApiOperation('browserSession')
  async session(@Req() req: IncomingMessage) {
    requireLocalBrowser(req);
    if (req.headers.authorization || !(await this.sessions.authorized(req)))
      throw new UnauthorizedException();
    return {
      status: 'paired',
      speech: this.sessions.speech(req),
      ...(this.sessions.grant(req) ? { homeAuthenticated: true } : {}),
    };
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
      Object.keys(input).some((key) => key !== 'code' && key !== 'speech') ||
      ('speech' in input && typeof input.speech !== 'boolean')
    )
      throw new UnauthorizedException();
    const token = await this.sessions.pair(
      input.code,
      'speech' in input && input.speech === true,
    );
    await this.sessions.logout(req);
    setCookie(res, token, lifetime, req);
    return { status: 'paired' };
  }
  @Post('logout')
  @ApiOperation('logoutBrowser')
  @HttpCode(200)
  async logout(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    requireLocalBrowser(req);
    await this.sessions.logout(req);
    setCookie(res, '', 0, req);
    return { status: 'signed_out' };
  }
}
