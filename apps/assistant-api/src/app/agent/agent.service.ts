import { AccountStore } from '../persistence/account-store';
import {
  Inject,
  Injectable,
  Optional,
  HttpException,
  ServiceUnavailableException,
  ForbiddenException,
} from '@nestjs/common';
import type { AgentResponse, AgentToolCall } from '@home-assist/contracts';
import { HomeService } from '../home/home.module';
import {
  LANGUAGE_MODEL,
  InferenceError,
  type LanguageModel,
  type ChatContext,
} from '../inference/language-model';
import { route, tools } from './tools';
import { ChatSessions } from './sessions';

interface AgentAudit {
  event: 'agent.request';
  requestId: string;
  operation: AgentToolCall['tool'] | 'chat' | 'session.end' | 'unrecognized';
  outcome: 'completed' | 'denied' | 'invalid' | 'cancelled' | 'failed';
}

@Injectable()
export class AgentService {
  private readonly shutdown = new AbortController();
  private readonly sessions = new ChatSessions();
  constructor(
    @Inject(HomeService) private readonly home: HomeService,
    @Inject(LANGUAGE_MODEL) private readonly model: LanguageModel,
    @Optional() @Inject(AccountStore) private readonly store?: AccountStore,
  ) {}
  onModuleDestroy() {
    this.shutdown.abort();
    this.sessions.clear();
  }
  async execute(
    input: unknown,
    client: AbortSignal,
    requestId: string,
    owner?: string,
    lighting?: ChatContext['lighting'],
  ): Promise<AgentResponse> {
    const audit: AgentAudit = {
      event: 'agent.request',
      requestId,
      operation: 'unrecognized',
      outcome: 'failed',
    };
    const signal = AbortSignal.any([client, this.shutdown.signal]);
    try {
      if (signal.aborted) throw new ServiceUnavailableException();
      const intent = route(input);
      let result: AgentResponse;
      if (intent.kind === 'chat') {
        audit.operation = 'chat';
        result = {
          kind: 'chat',
          ...(await this.sessions.turn(
            intent.sessionId,
            intent.message,
            async (ctx) =>
              this.chat(intent.message, signal, {
                ...((await this.store?.context(owner, ctx)) ?? ctx),
                lighting,
                retention: owner && this.store?.enabled ? 'account' : 'session',
              }),
          )),
        };
      } else if (intent.kind === 'session.end') {
        audit.operation = intent.kind;
        this.sessions.end(intent.sessionId);
        result = { kind: 'session.ended' };
      } else {
        audit.operation = intent.name;
        const tool = tools.get(intent.name);
        if (!tool) throw new ForbiddenException();
        result = await tool.run(this.home, intent.args, signal);
      }
      if (signal.aborted) throw new ServiceUnavailableException();
      audit.outcome = 'completed';
      return result;
    } catch (error) {
      if (signal.aborted) audit.outcome = 'cancelled';
      else if (error instanceof HttpException) {
        if (error.getStatus() === 403) audit.outcome = 'denied';
        if (error.getStatus() === 400) audit.outcome = 'invalid';
      }
      throw error;
    } finally {
      console.info(JSON.stringify(audit));
    }
  }
  private async chat(
    message: string,
    signal: AbortSignal,
    context: ChatContext,
  ): Promise<string> {
    // Chat is terminal. Never parse model output as a request or a tool call.
    try {
      let text = '';
      for await (const part of this.model.chat(message, signal, context)) {
        if (signal.aborted || text.length + part.length > 16384)
          throw new InferenceError('invalid_response');
        text += part;
      }
      if (signal.aborted || !text.trim())
        throw new InferenceError('invalid_response');
      return text;
    } catch (error) {
      if (error instanceof InferenceError) {
        if (error.code === 'busy') throw new HttpException('busy', 429);
        if (error.code === 'timeout') throw new HttpException('timeout', 504);
        if (error.code === 'invalid_response')
          throw new HttpException('invalid_response', 502);
      }
      throw new ServiceUnavailableException();
    }
  }
}
