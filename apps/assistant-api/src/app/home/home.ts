import type {
  LightState,
  LightingAction,
  ActionResult,
} from '@home-assist/contracts';
export interface LightingWriter {
  execute(
    action: LightingAction,
    signal: AbortSignal,
  ): Promise<ActionResult['outcome']>;
}
export const WRITER = Symbol('WRITER');
export class DeniedTarget extends Error {}
export const HOME = Symbol('HOME');
export interface HomeProvider {
  listAreas(signal: AbortSignal): Promise<string[]>;
  health(signal: AbortSignal): Promise<void>;
  readLight(id: string, signal: AbortSignal): Promise<LightState>;
}
export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function invalid(): never {
  throw new Error('Invalid Home Assistant response');
}
