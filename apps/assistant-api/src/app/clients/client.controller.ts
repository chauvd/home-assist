import { HomeAuth, type HomeGrant } from './home-auth';
import type { Scope } from './registry';
import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  ServiceUnavailableException,
  Inject,
  Req,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { BrowserSessions, requireLocalBrowser } from './browser';
import {
  ApiOperation,
  operationKey,
  clientScopes,
  type OperationId,
} from '../openapi/operations';
import { authenticate, registryName } from './registry';

export type ClientRequest = IncomingMessage & {
  clientIdentity?: { id: string; scopes: Scope[] };
  registryRevision?: string;
  homeGrant?: HomeGrant;
  stillAuthorized?: () => Promise<boolean>;
};

@Injectable()
export class ClientIdentityGuard implements CanActivate {
  constructor(
    @Inject(HomeAuth) private readonly auth: HomeAuth,
    @Inject(BrowserSessions) private readonly sessions: BrowserSessions,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<ClientRequest>();
    const operation: OperationId = Reflect.getMetadata(
      operationKey,
      context.getHandler(),
    );
    const scope = clientScopes[operation];
    if (scope === null) return true;
    if (!scope) throw new ForbiddenException();
    if (
      req.headers.authorization === undefined &&
      (await this.sessions.authorized(req))
    ) {
      requireLocalBrowser(req);
      if (scope === 'chat') req.homeGrant = this.sessions.grant(req);
      if (scope === 'diagnostics' || scope === 'chat') return true;
      if (
        (scope === 'speech.recognition' || scope === 'speech.synthesis') &&
        this.sessions.speech(req)
      )
        return true;
      throw new ForbiddenException();
    }
    if (this.auth.enabled) {
      if (!req.headers.authorization) throw new UnauthorizedException();
      if (
        req.headers.origin ||
        req.headers['sec-fetch-site'] ||
        req.headers.cookie
      )
        throw new ForbiddenException();
      const grant = await this.auth.machine(req.headers.authorization);
      const p = grant.assignment;
      const scopes: Scope[] = ['identity', 'diagnostics', 'chat', 'home.read'];
      if (p.control) scopes.push('home.write');
      if (!scopes.includes(scope)) throw new ForbiddenException();
      if (scope === 'chat') req.homeGrant = grant;
      if (operation === 'satelliteTurn') {
        const voice = req.headers['x-voice-turn'];
        if (voice !== undefined && voice !== '1')
          throw new BadRequestException();
        const turn = req.headers['x-turn-id'];
        this.auth.claimMachine(
          grant,
          typeof turn === 'string' ? turn : undefined,
        );
        req.homeGrant = grant;
        req.registryRevision = createHash('sha256')
          .update(JSON.stringify(p))
          .digest('hex');
        req.stillAuthorized = async () => {
          await this.auth.verify(grant);
          return true;
        };
      }
      req.clientIdentity = { id: p.id, scopes };
      return true;
    }
    const key = /^Bearer (sat_[a-f0-9]{64})$/.exec(
      req.headers.authorization ?? '',
    )?.[1];
    // Keep terminal grants separate from ordinary Compose client provisioning.
    const directory =
      operation === 'satelliteTurn' &&
      process.env.API_BIND_HOST === 'assistant-ingress'
        ? process.env.ASSISTANT_TURN_REGISTRY
        : process.env.ASSISTANT_CLIENT_REGISTRY;
    if (!directory || !key) throw new UnauthorizedException();
    let identity;
    try {
      const registry = await readFile(join(directory, registryName), 'utf8');
      identity = authenticate(registry, key);
      req.registryRevision = createHash('sha256')
        .update(registry)
        .digest('hex');
      if (operation === 'satelliteTurn') {
        req.stillAuthorized = async () => {
          try {
            return (
              (await readFile(join(directory, registryName), 'utf8')) ===
              registry
            );
          } catch {
            return false;
          }
        };
      }
    } catch {
      throw new ServiceUnavailableException();
    }
    if (!identity) throw new UnauthorizedException();
    if (!identity.scopes.includes(scope)) throw new ForbiddenException();
    req.clientIdentity = identity;
    return true;
  }
}

@Controller('clients')
export class ClientController {
  @Get('me')
  @ApiOperation('clientIdentity')
  identity(@Req() req: ClientRequest) {
    return req.clientIdentity;
  }
}
