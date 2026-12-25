import {
  Inject,
  Injectable,
  ForbiddenException,
  UnauthorizedException,
  Controller,
  Post,
  Body,
  HttpCode,
  Res,
  HttpException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { ActionResult, LightingAction } from '@home-assist/contracts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { HOME_CONFIG, type HomeConfig } from '../home/home.config';
import { WRITER, DeniedTarget, type LightingWriter } from '../home/home';
import { approved } from '../home/lighting';
import { ApiOperation } from '../openapi/operations';
import { parseAction } from './actions';

@Injectable()
export class WriterGuard implements CanActivate {
  constructor(
    @Inject(HOME_CONFIG) private readonly config: HomeConfig | null,
  ) {}
  canActivate(context: ExecutionContext) {
    const writer = this.config?.writer;
    if (!writer) throw new UnauthorizedException();
    const actual = Buffer.from(
      context.switchToHttp().getRequest<IncomingMessage>().headers
        .authorization ?? '',
    );
    const expected = Buffer.from('Bearer ' + writer.key);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw new UnauthorizedException();
    return true;
  }
}

@Injectable()
export class ActionService {
  get supportsLightWrites() {
    return !!this.writer && !!this.config?.writer?.lights.size;
  }
  private readonly shutdown = new AbortController();
  private busy = false;
  constructor(
    @Inject(HOME_CONFIG) private readonly config: HomeConfig | null,
    @Inject(WRITER) private readonly writer: LightingWriter | null,
  ) {}
  onModuleDestroy() {
    this.shutdown.abort();
  }
  async execute(
    input: unknown,
    client: AbortSignal,
    requestId: string,
    actorToken?: string,
  ): Promise<ActionResult> {
    let operation: LightingAction['tool'] | 'unrecognized' = 'unrecognized';
    let outcome: ActionResult['outcome'] | 'rejected' = 'rejected';
    let observed: ActionResult['observed'];
    try {
      const action = parseAction(input);
      operation = action.tool;
      if (
        !this.config?.writer ||
        !this.writer ||
        !approved(this.config.writer, action)
      )
        throw new ForbiddenException();
      if (this.busy) throw new HttpException('busy', 429);
      const signal = AbortSignal.any([
        client,
        this.shutdown.signal,
        AbortSignal.timeout(10000),
      ]);
      this.busy = true;
      try {
        if (signal.aborted) outcome = 'not_executed';
        else
          ({ outcome, observed } = await this.writer.execute(
            action,
            signal,
            actorToken,
          ));
      } catch (error) {
        if (error instanceof DeniedTarget) throw new ForbiddenException();
        outcome = 'unknown';
      } finally {
        this.busy = false;
      }
      return {
        tool: action.tool,
        entityId: action.arguments.entityId,
        outcome,
        ...(observed ? { observed } : {}),
      };
    } finally {
      console.info(
        JSON.stringify({
          event: 'agent.action',
          requestId,
          operation,
          outcome,
        }),
      );
    }
  }
}

@Controller('agent/actions')
@UseGuards(WriterGuard)
export class ActionController {
  constructor(@Inject(ActionService) private readonly actions: ActionService) {}
  @Post()
  @HttpCode(200)
  @ApiOperation('action')
  async act(
    @Body() input: unknown,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once('close', cancel);
    if (res.destroyed) cancel();
    try {
      return await this.actions.execute(
        input,
        client.signal,
        String(res.getHeader('X-Request-Id')),
      );
    } finally {
      res.off('close', cancel);
    }
  }
}
