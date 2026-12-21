export type DependencyStatus = 'ready' | 'unavailable' | 'disabled' | 'busy';
export interface DependencyHealth {
  inference: DependencyStatus;
  recognition: DependencyStatus;
  synthesis: DependencyStatus;
}
export interface ApiError {
  error: string;
}
export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | ({ type: 'error' } & ApiError);
export interface LightState {
  entityId: string;
  state: 'on' | 'off' | 'unknown' | 'unavailable';
  brightness: number | null;
  area: string | null;
}
