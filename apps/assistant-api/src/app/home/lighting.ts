import type {
  LightingAction,
  ActionResult,
  LightObservation,
} from '@home-assist/contracts';
import { setTimeout as delay } from 'node:timers/promises';
import type { LightingVerification } from '../configuration/limits';
import { HomeRest } from './rest';
import {
  DeniedTarget,
  invalid,
  record,
  type LightingWriter,
  type WriteResult,
} from './home';
import type { HomeConfig } from './home.config';
type Policy = Pick<NonNullable<HomeConfig['writer']>, 'lights' | 'scenes'>;
export function approved(policy: Policy, action: LightingAction) {
  const id = action.arguments.entityId;
  switch (action.tool) {
    case 'scenes.activate':
      return policy.scenes.has(id);
    case 'lights.brightness':
      return (
        Number.isInteger(action.arguments.brightness) &&
        action.arguments.brightness >= 1 &&
        action.arguments.brightness <= 255 &&
        policy.lights.has(id)
      );
    case 'lights.on':
    case 'lights.off':
      return policy.lights.has(id);
    default:
      return false;
  }
}

export class HomeLighting extends HomeRest implements LightingWriter {
  constructor(
    private readonly endpoint: Pick<HomeConfig, 'origin' | 'token'>,
    private readonly policy: Policy,
    private readonly verification: () => LightingVerification,
  ) {
    super(endpoint);
  }
  private async inspectLight(
    id: string,
    signal: AbortSignal,
  ): Promise<LightObservation> {
    const row = await this.get('states/' + id, signal);
    if (row.entity_id !== id || !record(row.attributes)) return invalid();
    // Reject groups. Their membership could bypass per-light approval.
    if ('entity_id' in row.attributes) throw new DeniedTarget();
    if (row.state !== 'on' && row.state !== 'off') return invalid();
    const brightness = row.attributes.brightness;
    if (row.state === 'off' || brightness == null) return { state: row.state };
    if (
      typeof brightness !== 'number' ||
      !Number.isInteger(brightness) ||
      brightness < 0 ||
      brightness > 255
    )
      return invalid();
    return { state: row.state, brightness };
  }
  private async verifyLight(
    action: Exclude<LightingAction, { tool: 'scenes.activate' }>,
    parent: AbortSignal,
    settings: LightingVerification,
    outcome: 'executed' | 'unknown',
  ): Promise<WriteResult> {
    const { verificationTimeoutMs, pollIntervalMs, brightnessTolerance } =
      settings;
    const signal = AbortSignal.any([
      parent,
      AbortSignal.timeout(verificationTimeoutMs),
    ]);
    let observed: LightObservation | undefined;
    // Only GETs are allowed after dispatch. A matching observation cannot
    // establish delivery when the original service response was lost.
    while (!signal.aborted) {
      try {
        const current = await this.inspectLight(
          action.arguments.entityId,
          signal,
        );
        if (signal.aborted) break;
        observed = current;
        const matches =
          action.tool === 'lights.brightness'
            ? current.state === 'on' &&
              current.brightness !== undefined &&
              current.brightness > 0 &&
              Math.abs(current.brightness - action.arguments.brightness) <=
                brightnessTolerance
            : current.state === (action.tool === 'lights.on' ? 'on' : 'off');
        if (matches)
          return {
            outcome: outcome === 'executed' ? 'verified' : 'unknown',
            observed,
          };
      } catch (error) {
        if (error instanceof DeniedTarget || signal.aborted) break;
        // Keep the last valid observation across transient read failures.
      }
      try {
        await delay(pollIntervalMs, undefined, { signal });
      } catch (error) {
        if (!signal.aborted) throw error;
        break;
      }
    }
    return { outcome, ...(observed ? { observed } : {}) };
  }
  private async inspectScene(id: string, signal: AbortSignal) {
    const row = await this.get('states/' + id, signal);
    if (
      row.entity_id !== id ||
      !record(row.attributes) ||
      typeof row.state !== 'string' ||
      row.state === 'unavailable'
    )
      return invalid();
    const members = row.attributes.entity_id;
    if (
      !Array.isArray(members) ||
      !members.length ||
      members.length > 16 ||
      members.some(
        (member) =>
          typeof member !== 'string' || !this.policy.lights.has(member),
      )
    )
      throw new DeniedTarget();
    for (const member of members) await this.inspectLight(member, signal);
    return row.state;
  }
  async execute(
    action: LightingAction,
    signal: AbortSignal,
    actorToken?: string,
  ): Promise<WriteResult> {
    if (actorToken !== undefined) {
      if (!actorToken) throw new DeniedTarget();
      return new HomeLighting(
        { origin: this.endpoint.origin, token: actorToken },
        this.policy,
        this.verification,
      ).execute(action, signal);
    }
    if (!approved(this.policy, action)) throw new DeniedTarget();
    const settings = this.verification();
    const id = action.arguments.entityId;
    let phase: ActionResult['outcome'] = 'not_executed';
    try {
      signal.throwIfAborted();
      let previous: string | undefined;
      if (action.tool === 'scenes.activate')
        previous = await this.inspectScene(id, signal);
      else await this.inspectLight(id, signal);
      signal.throwIfAborted();
      const path =
        action.tool === 'scenes.activate'
          ? 'services/scene/turn_on'
          : action.tool === 'lights.off'
            ? 'services/light/turn_off'
            : 'services/light/turn_on';
      const body = {
        entity_id: id,
        ...(action.tool === 'lights.brightness'
          ? { brightness: action.arguments.brightness }
          : {}),
      };
      // Once dispatched, loss of the response cannot establish non-execution.
      phase = 'unknown';
      try {
        const result = await this.request(path, signal, body);
        if (Array.isArray(result)) phase = 'executed';
      } catch {
        // Delivery is uncertain. Never repeat the POST.
      }
      if (action.tool === 'scenes.activate') {
        if (phase !== 'executed') return { outcome: phase };
        const row = await this.get('states/' + id, signal);
        if (
          row.entity_id === id &&
          typeof row.state === 'string' &&
          Number.isFinite(Date.parse(row.state)) &&
          (previous === 'unknown' ||
            Date.parse(row.state) > Date.parse(previous ?? ''))
        )
          return { outcome: 'verified' };
        return { outcome: phase };
      }
      return await this.verifyLight(action, signal, settings, phase);
    } catch (error) {
      if (error instanceof DeniedTarget && phase === 'not_executed')
        throw error;
      return { outcome: phase };
    }
  }
}
