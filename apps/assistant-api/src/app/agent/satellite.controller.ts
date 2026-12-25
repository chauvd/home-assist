import { BrowserSessions } from '../clients/browser';
import {
  LANGUAGE_MODEL,
  type LanguageModel,
} from '../inference/language-model';
import { Settings } from '../configuration/settings';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import type { ClientRequest } from '../clients/client.controller';
import { ApiOperation } from '../openapi/operations';
import { SatelliteService } from './satellite.service';
import { browserLightIdentity } from '../clients/browser-lights';

@Controller()
export class SatelliteController {
  constructor(
    @Inject(BrowserSessions) private readonly sessions: BrowserSessions,
    @Inject(LANGUAGE_MODEL) private readonly model: LanguageModel,
    @Inject(Settings) private readonly settings: Settings,
    @Inject(SatelliteService) private readonly satellite: SatelliteService,
  ) {}

  @Post('satellite/turns')
  @HttpCode(200)
  @ApiOperation('satelliteTurn')
  async turn(
    @Body() body: unknown,
    @Req() request: ClientRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const {
      clientIdentity: identity,
      registryRevision: revision,
      stillAuthorized,
    } = request;
    if (!identity || !revision || !stillAuthorized)
      throw new ForbiddenException();
    return this.dispatch(body, response, async () => ({
      selectRead: this.selector(),
      ...identity,
      satellite: true,
      owner: request.homeGrant?.assignment.userId,
      homeToken: request.homeGrant?.token,
      voice: request.headers['x-voice-turn'] === '1',
      revision,
      stillAuthorized,
    }));
  }

  private selector() {
    return this.settings.selectReads
      ? this.model.selectLightRead?.bind(this.model)
      : undefined;
  }

  @Get('browser/phrases')
  @Header('Cache-Control', 'no-store')
  @ApiOperation('browserPhrases')
  async phrases(@Req() request: ClientRequest) {
    await browserLightIdentity(
      request,
      AbortSignal.timeout(3000),
      this.sessions,
    );
    return {
      phrases: this.settings.phrases,
      revision: this.settings.status().revision,
    };
  }
  @Post('browser/lights')
  @HttpCode(200)
  @ApiOperation('browserLights')
  async lights(
    @Body() body: unknown,
    @Req() request: ClientRequest,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.dispatch(body, response, async (signal) => {
      const identity = await browserLightIdentity(
        request,
        signal,
        this.sessions,
      );
      const revision = request.headers['x-phrase-revision'];
      if (
        revision !== undefined &&
        revision !== this.settings.status().revision
      )
        throw new ForbiddenException();
      this.sessions.claim(request);
      return {
        ...identity,
        selectRead: this.selector(),
        voice: request.headers['x-voice-turn'] === '1',
      };
    });
  }

  private async dispatch(
    body: unknown,
    response: ServerResponse,
    authenticate: (
      signal: AbortSignal,
    ) => Promise<Parameters<SatelliteService['turn']>[1]>,
  ) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    response.once('close', cancel);
    if (response.destroyed) cancel();
    try {
      return await this.satellite.turn(
        body,
        await authenticate(controller.signal),
        controller.signal,
        String(response.getHeader('X-Request-Id')),
      );
    } finally {
      response.off('close', cancel);
    }
  }
}
