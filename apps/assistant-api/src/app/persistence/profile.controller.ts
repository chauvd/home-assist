import {
  Body,
  BadRequestException,
  StreamableFile,
  Controller,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { ClientRequest } from '../clients/client.controller';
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
  @Post('feedback')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation('feedback')
  async feedback(@Req() req: ClientRequest, @Body() input: unknown) {
    const owner = req.homeGrant?.assignment.userId;
    if (!owner) throw new UnauthorizedException();
    return this.store.rate(owner, input);
  }
  @Post('recording')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation('recording')
  async recording(@Req() req: IncomingMessage, @Body() input: unknown) {
    requireLocalBrowser(req);
    if (req.headers.authorization || !(await this.sessions.authorized(req)))
      throw new UnauthorizedException();
    const owner = this.sessions.grant(req)?.assignment.userId;
    if (!owner) throw new UnauthorizedException();
    if (Buffer.isBuffer(input) && this.sessions.speech(req)) {
      await this.store.audio(owner, req.headers['x-turn-id'], input);
      return { saved: true };
    }
    if (
      !input ||
      typeof input !== 'object' ||
      !('id' in input) ||
      Object.keys(input).length !== 1
    )
      throw new BadRequestException();
    const wav = await this.store.audio(owner, input.id);
    if (!wav) throw new BadRequestException();
    return new StreamableFile(wav, { type: 'audio/wav', length: wav.length });
  }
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
