import type { LightingAction, ActionResult } from '@home-assist/contracts';
import { HomeRest } from './rest';
import { DeniedTarget, invalid, record, type LightingWriter } from './home';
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
    connection: Pick<HomeConfig, 'origin' | 'token'>,
    private readonly policy: Policy,
  ) {
    super(connection);
  }
  private async inspectLight(id: string, signal: AbortSignal) {
    const row = await this.get('states/' + id, signal);
    if (row.entity_id !== id || !record(row.attributes)) return invalid();
    // Reject groups. Their membership could bypass per-light approval.
    if ('entity_id' in row.attributes) throw new DeniedTarget();
    if (row.state !== 'on' && row.state !== 'off') return invalid();
    return { state: row.state, brightness: row.attributes.brightness };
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
  ): Promise<ActionResult['outcome']> {
    if (!approved(this.policy, action)) throw new DeniedTarget();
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
      const result = await this.request(path, signal, body);
      if (!Array.isArray(result)) return phase;
      phase = 'executed';
      if (action.tool === 'scenes.activate') {
        const row = await this.get('states/' + id, signal);
        if (
          row.entity_id === id &&
          typeof row.state === 'string' &&
          Number.isFinite(Date.parse(row.state)) &&
          (previous === 'unknown' ||
            Date.parse(row.state) > Date.parse(previous ?? ''))
        )
          return 'verified';
        return phase;
      }
      const after = await this.inspectLight(id, signal);
      if (action.tool === 'lights.brightness')
        return after.state === 'on' &&
          after.brightness === action.arguments.brightness
          ? 'verified'
          : phase;
      return after.state === (action.tool === 'lights.on' ? 'on' : 'off')
        ? 'verified'
        : phase;
    } catch (error) {
      if (error instanceof DeniedTarget && phase === 'not_executed')
        throw error;
      return phase;
    }
  }
}
