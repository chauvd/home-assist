import { spokenFeedback } from '@home-assist/contracts';
import { randomUUID } from 'node:crypto';
import { AccountStore, parseExchange } from '../persistence/account-store';
import {
  LANGUAGE_MODEL,
  type LanguageModel,
} from '../inference/language-model';
import { presentResult, type LightResult } from './light-summary';
import type { Trace } from '../persistence/events';
import { chooseRead, readSubject, type SelectRead } from './read-selection';
import { Settings } from '../configuration/settings';
import {
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  ActionResult,
  SatelliteReply,
  LightObservation,
  LightSummary,
} from '@home-assist/contracts';
import type { Scope } from '../clients/registry';
import {
  SATELLITE_LIGHTS,
  type SatelliteLights,
} from '../mcp/satellite-lights';
import { ActionService } from './action.controller';
import { AgentService } from './agent.service';
import {
  interpret,
  parseTurn,
  resolveLight,
  type Intent,
} from './satellite-intent';

interface Session {
  previous?: string;
  busy: boolean;
  timer?: NodeJS.Timeout;
  last?: string;
  chat?: string;
}
type Identity = {
  owner?: string;
  homeToken?: string;
  voice?: boolean;
  satellite?: boolean;
  selectRead?: SelectRead;
  id: string;
  scopes: readonly Scope[];
  revision: string;
  stillAuthorized: () => Promise<boolean>;
};
const clarify: SatelliteReply = {
  kind: 'clarify',
  text: 'Which approved light do you mean? Try “List lights” and use its exact name.',
};

function describe(reading: LightObservation, level = false) {
  if (reading.state === 'off') return 'off';
  if (reading.brightness === undefined)
    return level ? 'on, but brightness is unavailable' : 'on';
  return 'on at ' + Math.round((reading.brightness * 100) / 255) + '%';
}
function outcome(result: ActionResult, description: string): SatelliteReply {
  const { observed } = result;
  const reading =
    observed && result.outcome !== 'verified'
      ? ' Home Assistant last reported ' +
        observed.state +
        (observed.brightness === undefined
          ? ''
          : ' at ' + Math.round((observed.brightness * 100) / 255) + '%') +
        '.'
      : '';
  const messages = {
    verified: description,
    executed: 'Command sent, but the new state could not be verified.',
    unknown:
      'The command outcome is unknown. Check the light before trying again.',
    not_executed: 'The command was not executed.',
  };
  return {
    kind: 'action',
    outcome: result.outcome,
    ...(observed ? { observed } : {}),
    text: messages[result.outcome] + reading,
  };
}

@Injectable()
export class SatelliteService {
  private readonly recentVoiceWrites = new Map<string, number>();
  private readonly sessions = new Map<string, Session>();
  private readonly shutdown = new AbortController();
  constructor(
    @Inject(LANGUAGE_MODEL) private readonly model: LanguageModel,
    @Inject(AccountStore) private readonly store: AccountStore,
    @Inject(Settings) private readonly settings: Settings,
    @Inject(AgentService) private readonly agent: AgentService,
    @Inject(ActionService) private readonly actions: ActionService,
    @Inject(SATELLITE_LIGHTS) private readonly home: SatelliteLights | null,
  ) {}
  onModuleDestroy() {
    this.shutdown.abort();
    for (const session of this.sessions.values()) clearTimeout(session.timer);
    this.sessions.clear();
  }
  async turn(
    input: unknown,
    identity: Identity,
    client: AbortSignal,
    requestId: string,
  ): Promise<SatelliteReply> {
    let exchange;
    if (input && typeof input === 'object' && 'exchange' in input) {
      const { exchange: raw, ...turn } = input;
      exchange = parseExchange(raw);
      input = turn;
    }
    const request = parseTurn(input);
    const key = identity.id + ':' + identity.revision + ':' + request.sessionId;
    const signal = AbortSignal.any([client, this.shutdown.signal]);
    if (signal.aborted) throw new ServiceUnavailableException();
    const session: Session = this.sessions.get(key) ?? { busy: false };
    if (session.busy || (!this.sessions.has(key) && this.sessions.size >= 32))
      throw new HttpException('busy', 429);
    clearTimeout(session.timer);
    if ('reset' in request) {
      this.sessions.delete(key);
      if (session.chat)
        await this.agent.execute(
          { endSession: session.chat },
          signal,
          requestId,
        );
      return { kind: 'reset', text: 'Conversation cleared.' };
    }
    session.busy = true;
    this.sessions.set(key, session);
    const intent = interpret(request.message, this.settings.phrases);
    let result = 'failed';
    const start = performance.now();
    let trace: Trace | undefined;
    try {
      if (
        identity.satellite &&
        identity.owner &&
        identity.voice &&
        session.previous &&
        spokenFeedback(request.message)
      ) {
        const rated = await this.store.rate(identity.owner, {
          id: session.previous,
          reaction: request.message,
        });
        result = 'feedback';
        return {
          kind: 'feedback',
          text: '',
          feedback: rated.feedback ?? undefined,
        };
      }
      session.previous = undefined;
      const reply = await this.respond(
        intent,
        request.message,
        identity,
        session,
        signal,
        requestId,
      );
      result = reply.outcome ?? reply.kind;
      let fallback = 'not applicable';
      const presented = await presentResult(
        reply,
        this.model,
        signal,
        (reason) => {
          fallback = reason;
        },
      );
      if (
        identity.owner &&
        ['lights.list', 'lights.state', 'action'].includes(reply.kind)
      ) {
        trace = {
          before: reply.text,
          response: presented.text,
          speechText: presented.text,
          verification: reply.outcome ?? 'read',
          fallback,
          model: this.model.modelVersion ?? 'unknown',
          prompt: 'light-summary-v1',
        };
      }
      if (identity.owner && !signal.aborted) {
        if (
          presented.lights?.length &&
          (await this.store.order(identity.owner)) === 'on-first'
        )
          presented.lights.sort(
            (a, b) => Number(b.state === 'on') - Number(a.state === 'on'),
          );
        exchange ??= {
          id: randomUUID(),
          conversationId: request.sessionId,
          transcript: identity.voice ? request.message : undefined,
        };
        await this.store.record(
          identity.owner,
          request.message,
          presented.text,
          exchange,
        );
        if (identity.satellite) session.previous = exchange.id;
      }
      return presented;
    } catch (error) {
      session.last = undefined;
      if (error instanceof ForbiddenException) result = 'denied';
      if (signal.aborted) result = 'cancelled';
      throw error;
    } finally {
      if (identity.owner)
        await this.store.audit(
          identity.owner,
          requestId,
          {
            operation: intent.kind,
            outcome: result,
            elapsedMs: Math.round(performance.now() - start),
          },
          trace,
        );
      session.busy = false;
      if (!session.chat && !session.last && !session.previous)
        this.sessions.delete(key);
      else if (this.sessions.has(key))
        session.timer = setTimeout(
          () => this.sessions.delete(key),
          600000,
        ).unref();
      console.info(
        JSON.stringify({
          event: 'satellite.turn',
          operation: intent.kind,
          outcome: result,
          requestId,
        }),
      );
    }
  }

  private async respond(
    intent: Intent,
    message: string,
    identity: Identity,
    session: Session,
    signal: AbortSignal,
    requestId: string,
  ): Promise<LightResult> {
    const previous = session.last;
    session.last = undefined;
    if (intent.kind === 'chat') {
      if (!identity.scopes.includes('chat')) throw new ForbiddenException();
      const reply = await this.agent.execute(
        { mode: 'chat', message, sessionId: session.chat ?? 'new' },
        signal,
        requestId,
        identity.owner,
        !this.home || !identity.scopes.includes('home.read')
          ? 'none'
          : this.actions.supportsLightWrites &&
              identity.scopes.includes('home.write')
            ? 'control'
            : 'read',
      );
      if (reply.kind !== 'chat') throw new ServiceUnavailableException();
      session.chat = reply.sessionId;
      return { kind: 'chat', text: reply.text };
    }
    const selector = identity.selectRead;
    if (intent.kind === 'clarify' && !selector) return clarify;
    if (!identity.scopes.includes('home.read') || !this.home)
      throw new ForbiddenException();
    const writing = intent.kind === 'power' || intent.kind === 'brightness';
    if (writing && !identity.scopes.includes('home.write'))
      throw new ForbiddenException();
    if ('target' in intent && intent.target === 'it' && !previous)
      return clarify;
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
    let light;
    try {
      const view = await this.home.lookup(deadline, identity.homeToken);
      if (!view.lights.length) return clarify;
      if (!(await identity.stillAuthorized())) throw new ForbiddenException();
      deadline.throwIfAborted();
      const unresolvedQuestion =
        (intent.kind === 'level' || intent.kind === 'state') &&
        intent.target &&
        intent.target !== 'it' &&
        !/^(?:the )?dimmer$/.test(intent.target) &&
        !resolveLight(view.lights, intent.target, previous);
      if (selector && (intent.kind === 'clarify' || unresolvedQuestion)) {
        const subject = readSubject(message, view.lights);
        if (!subject) return clarify;
        let level: boolean | undefined;
        let declined = false;
        try {
          const reading = await view.state(
            subject.id,
            deadline,
            async (stop) => {
              const selected = await chooseRead(
                selector,
                message,
                identity.stillAuthorized,
                stop,
              );
              if (!selected) {
                declined = true;
                return false;
              }
              level = selected === 'brightness';
              console.info(
                JSON.stringify({
                  event: 'satellite.read_selection',
                  operation: selected,
                  requestId,
                }),
              );
              return true;
            },
          );
          if (level === undefined) return clarify;
          deadline.throwIfAborted();
          if (!(await identity.stillAuthorized()))
            throw new ForbiddenException();
          return {
            kind: 'lights.state',
            fact: { name: subject.name, value: describe(reading, level) },
            text: subject.name + ' is ' + describe(reading, level) + '.',
          };
        } catch (error) {
          if (declined && !deadline.aborted) return clarify;
          throw error;
        }
      }
      if (intent.kind === 'list') {
        const rows: LightSummary[] = [];
        for (const item of view.lights) {
          const reading = await view.state(item.id, deadline);
          rows.push({
            name: item.name,
            state: reading.state,
            ...(reading.state === 'on' && reading.brightness !== undefined
              ? { percent: Math.round((reading.brightness * 100) / 255) }
              : {}),
          });
        }
        rows.sort((a, b) =>
          a.name.localeCompare(b.name, 'en', {
            numeric: true,
            sensitivity: 'base',
          }),
        );
        if (view.lights.length === 1) session.last = view.lights[0].id;
        return {
          kind: 'lights.list',
          lights: rows,
          text: rows
            .map(
              (row) =>
                row.name +
                '  |  ' +
                row.state +
                (row.percent === undefined ? '' : '  ' + row.percent + '%'),
            )
            .join('\n'),
        };
      }
      if (!('target' in intent)) return clarify;
      light =
        intent.target === undefined ||
        (intent.kind === 'level' && /^(?:the )?dimmer$/.test(intent.target))
          ? view.lights.length === 1
            ? view.lights[0]
            : undefined
          : resolveLight(view.lights, intent.target, previous);
      if (!light) return clarify;
      if (intent.kind === 'state' || intent.kind === 'level') {
        const state = await view.state(light.id, deadline);
        session.last = light.id;
        return {
          kind: 'lights.state',
          fact: {
            name: light.name,
            value: describe(state, intent.kind === 'level'),
          },
          text:
            light.name +
            ' is ' +
            describe(state, intent.kind === 'level') +
            '.',
        };
      }
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        signal.aborted ||
        (error instanceof HttpException && error.getStatus() === 429)
      )
        throw error;
      return {
        kind: 'unavailable',
        text: 'Home Assistant is unavailable or the light could not be verified. State unknown. No command sent.',
      };
    }
    const action =
      intent.kind === 'brightness'
        ? {
            tool: 'lights.brightness',
            arguments: {
              entityId: light.id,
              brightness: Math.round((intent.percent * 255) / 100),
            },
          }
        : {
            tool: intent.on ? 'lights.on' : 'lights.off',
            arguments: { entityId: light.id },
          };
    if (identity.homeToken && !(await identity.stillAuthorized()))
      throw new ForbiddenException();
    signal.throwIfAborted();
    if (identity.voice && identity.homeToken) {
      // Coalesce the same deterministic action heard by two microphones.
      const now = Date.now();
      for (const [key, until] of this.recentVoiceWrites)
        if (until <= now) this.recentVoiceWrites.delete(key);
      const key = JSON.stringify(action);
      if (this.recentVoiceWrites.has(key))
        throw new HttpException('duplicate', 409);
      this.recentVoiceWrites.set(key, now + 3000);
    }
    const executed = await this.actions.execute(
      action,
      signal,
      requestId,
      identity.homeToken,
    );
    const actual = executed.observed?.brightness;
    const value =
      intent.kind === 'brightness'
        ? 'set to ' +
          (actual === undefined
            ? intent.percent
            : Math.round((actual * 100) / 255)) +
          '%'
        : intent.on
          ? 'on'
          : 'off';
    const reply = outcome(executed, light.name + ' is ' + value + '.');
    if (executed.outcome !== 'verified') return reply;
    session.last = light.id;
    return { ...reply, fact: { name: light.name, value } };
  }
}
