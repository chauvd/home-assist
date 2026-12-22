import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { route } from '../agent/tools';
import { authenticate } from '../clients/registry';
import { lightId } from '../home/home.config';

// Only for the isolated verification API. Never register on the shared API.
export class VerificationGuard implements CanActivate {
  private verifier?: string;
  private expires = 0;

  constructor(
    private readonly registry: () => string,
    private readonly target: string,
  ) {
    if (!lightId.test(target)) throw Error('Invalid verification target');
  }

  grantOnce() {
    this.revoke();
    this.verifier = this.registry();
    this.expires = performance.now() + 60_000;
  }

  revoke() {
    this.verifier = undefined;
  }

  canActivate(context: ExecutionContext) {
    if (!this.verifier || performance.now() >= this.expires) return false;
    const request = context
      .switchToHttp()
      .getRequest<IncomingMessage & { body: unknown }>();
    const key = /^Bearer (sat_[a-f0-9]{64})$/.exec(
      request.headers.authorization ?? '',
    )?.[1];
    if (!key) return false;
    try {
      const current = this.registry();
      if (current !== this.verifier) {
        this.revoke();
        return false;
      }
      if (!authenticate(current, key)) return false;
    } catch {
      this.revoke();
      return false;
    }
    const intent = route(request.body);
    if (
      intent.kind !== 'tool' ||
      intent.name !== 'lights.state' ||
      intent.args.entityId !== this.target ||
      Object.keys(intent.args).length !== 1
    )
      return false;
    this.revoke();
    return true;
  }
}
