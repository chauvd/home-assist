import { ApiOperation } from '../openapi/operations';
import { ConfigurationModule } from '../configuration/configuration.module';
import { Settings } from '../configuration/settings';
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  Param,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
  HttpException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HOME_CONFIG,
  homeConfig,
  lightId,
  type HomeConfig,
} from './home.config';
import { HOME, type HomeProvider } from './home';
import { HomeAssistant } from './home-assistant';
import { WRITER } from './home';
import { HomeLighting } from './lighting';
import {
  ActionController,
  ActionService,
  WriterGuard,
} from '../agent/action.controller';
import type { LightState } from '@home-assist/contracts';

@Injectable()
export class HomeService {
  private readonly shutdown = new AbortController();
  private active = 0;
  constructor(
    @Inject(HOME_CONFIG) private readonly config: HomeConfig | null,
    @Inject(HOME) private readonly provider: HomeProvider | null,
  ) {}
  requireReader(authorization?: string) {
    const actual = Buffer.from(authorization ?? '');
    const expected = Buffer.from('Bearer ' + this.config?.client);
    if (
      !this.config ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      throw new UnauthorizedException();
  }
  approvedLights() {
    if (!this.config) throw new ServiceUnavailableException();
    return [...this.config.approved].sort();
  }
  onModuleDestroy() {
    this.shutdown.abort();
  }
  async read(id: string, client: AbortSignal): Promise<LightState>;
  async read(
    id: string | undefined,
    client: AbortSignal,
  ): Promise<LightState | { status: string }>;
  async read(id: string | undefined, client: AbortSignal) {
    if (!this.config || !this.provider) throw new ServiceUnavailableException();
    if (id !== undefined) {
      if (!lightId.test(id)) throw new BadRequestException();
      if (!this.config.approved.has(id)) throw new ForbiddenException();
    }
    return this.run(client, async (provider, signal) => {
      if (id) return provider.readLight(id, signal);
      await provider.health(signal);
      return { status: 'ready' };
    });
  }
  listAreas(client: AbortSignal) {
    return this.run(client, (provider, signal) => provider.listAreas(signal));
  }
  private async run<T>(
    client: AbortSignal,
    operation: (provider: HomeProvider, signal: AbortSignal) => Promise<T>,
  ) {
    if (!this.config || !this.provider) throw new ServiceUnavailableException();
    if (client.aborted || this.shutdown.signal.aborted)
      throw new ServiceUnavailableException();
    if (this.active >= 4) throw new HttpException('busy', 429);
    const timeout = AbortSignal.timeout(5000);
    const signal = AbortSignal.any([timeout, client, this.shutdown.signal]);
    this.active++;
    try {
      return await operation(this.provider, signal);
    } catch {
      if (timeout.aborted) throw new HttpException('timeout', 504);
      throw new ServiceUnavailableException();
    } finally {
      this.active--;
    }
  }
}

@Injectable()
export class ClientGuard implements CanActivate {
  constructor(@Inject(HomeService) private readonly service: HomeService) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<IncomingMessage>();
    this.service.requireReader(req.headers.authorization);
    return true;
  }
}

@Controller('home')
@UseGuards(ClientGuard)
class HomeController {
  constructor(@Inject(HomeService) private readonly service: HomeService) {}
  private async read(res: ServerResponse, id?: string) {
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once('close', cancel);
    try {
      return await this.service.read(id, client.signal);
    } finally {
      res.off('close', cancel);
    }
  }
  @ApiOperation('homeHealth')
  @Get('health')
  health(@Res({ passthrough: true }) res: ServerResponse) {
    return this.read(res);
  }
  @ApiOperation('light')
  @Get('lights/:id')
  light(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    return this.read(res, id);
  }
}

@Module({
  imports: [ConfigurationModule],
  exports: [HomeService, ClientGuard, ActionService, HOME_CONFIG],
  controllers: [HomeController, ActionController],
  providers: [
    WriterGuard,
    ActionService,
    {
      provide: WRITER,
      inject: [HOME_CONFIG, Settings],
      useFactory: (config: HomeConfig | null, settings: Settings) =>
        config?.writer
          ? new HomeLighting(
              { origin: config.origin, token: config.token },
              { lights: config.writer.lights, scenes: config.writer.scenes },
              () => settings.lighting,
            )
          : null,
    },
    HomeService,
    ClientGuard,
    { provide: HOME_CONFIG, useFactory: () => homeConfig(process.env) ?? null },
    {
      provide: HOME,
      inject: [HOME_CONFIG],
      useFactory: (cfg: HomeConfig | null) =>
        cfg
          ? new HomeAssistant({
              origin: cfg.origin,
              token: cfg.token,
              approved: cfg.approved,
            })
          : null,
    },
  ],
})
export class HomeModule {}
