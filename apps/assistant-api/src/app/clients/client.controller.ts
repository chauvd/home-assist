import {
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
  clientIdentity?: NonNullable<ReturnType<typeof authenticate>>;
  registryRevision?: string;
  stillAuthorized?: () => Promise<boolean>;
};

@Injectable()
export class ClientIdentityGuard implements CanActivate {
  constructor(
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
    if (req.headers.authorization === undefined && this.sessions.valid(req)) {
      requireLocalBrowser(req);
      if (scope === 'diagnostics' || scope === 'chat') return true;
      if (
        (scope === 'speech.recognition' || scope === 'speech.synthesis') &&
        this.sessions.speech(req)
      )
        return true;
      throw new ForbiddenException();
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
