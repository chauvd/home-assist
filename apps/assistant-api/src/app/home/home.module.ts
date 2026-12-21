import { ApiOperation } from '../openapi/operations';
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

@Injectable()
class ClientGuard implements CanActivate {
  constructor(
    @Inject(HOME_CONFIG) private readonly config: HomeConfig | null,
  ) {}
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<IncomingMessage>();
    const actual = Buffer.from(req.headers.authorization ?? '');
    const expected = Buffer.from('Bearer ' + this.config?.client);
    if (
      !this.config ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      throw new UnauthorizedException();
    return true;
  }
}

@Injectable()
class HomeService {
  private readonly shutdown = new AbortController();
  private active = 0;
  constructor(
    @Inject(HOME_CONFIG) private readonly config: HomeConfig | null,
    @Inject(HOME) private readonly provider: HomeProvider | null,
  ) {}
  onModuleDestroy() {
    this.shutdown.abort();
  }
  async read(id: string | undefined, client: AbortSignal) {
    if (!this.config || !this.provider) throw new ServiceUnavailableException();
    if (id !== undefined) {
      if (!lightId.test(id)) throw new BadRequestException();
      if (!this.config.approved.has(id)) throw new ForbiddenException();
    }
    if (this.active >= 4) throw new HttpException('busy', 429);
    const timeout = AbortSignal.timeout(5000);
    const signal = AbortSignal.any([timeout, client, this.shutdown.signal]);
    this.active++;
    try {
      if (id) return await this.provider.readLight(id, signal);
      await this.provider.health(signal);
      return { status: 'ready' };
    } catch {
      if (timeout.aborted) throw new HttpException('timeout', 504);
      throw new ServiceUnavailableException();
    } finally {
      this.active--;
    }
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
  controllers: [HomeController],
  providers: [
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
