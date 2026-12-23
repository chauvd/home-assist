import {
  Body,
  Controller,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { BrowserSessions, requireLocalBrowser } from '../clients/browser';
import { ApiOperation } from '../openapi/operations';
import { AccountStore } from './account-store';

@Controller('browser')
export class ProfileController {
  constructor(
    @Inject(BrowserSessions) private readonly sessions: BrowserSessions,
    @Inject(AccountStore) private readonly store: AccountStore,
  ) {}
  @Post('profile')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation('browserProfile')
  async profile(@Req() req: IncomingMessage, @Body() input: unknown) {
    requireLocalBrowser(req);
    if (req.headers.authorization || !(await this.sessions.authorized(req)))
      throw new UnauthorizedException();
    const owner = this.sessions.grant(req)?.assignment.userId;
    if (!owner) throw new UnauthorizedException();
    return this.store.profile(owner, input);
  }
}
