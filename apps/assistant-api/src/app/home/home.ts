import type { LightState } from '@home-assist/contracts';
export const HOME = Symbol('HOME');
export interface HomeProvider {
  health(signal: AbortSignal): Promise<void>;
  readLight(id: string, signal: AbortSignal): Promise<LightState>;
}
export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export function invalid(): never {
  throw new Error('Invalid Home Assistant response');
}
