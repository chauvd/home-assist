import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { ClientGuard } from '../home/home.module';
import { ApiOperation } from '../openapi/operations';
import { AgentService } from './agent.service';

@Controller('agent')
@UseGuards(ClientGuard)
export class AgentController {
  constructor(@Inject(AgentService) private readonly agent: AgentService) {}
  @ApiOperation('agent')
  @Post()
  @HttpCode(200)
  async turn(
    @Body() input: unknown,
    @Res({ passthrough: true }) res: ServerResponse,
  ) {
    const client = new AbortController();
    const cancel = () => client.abort();
    res.once('close', cancel);
    if (res.destroyed) cancel();
    try {
      return await this.agent.execute(
        input,
        client.signal,
        String(res.getHeader('X-Request-Id')),
      );
    } finally {
      res.off('close', cancel);
    }
  }
}
