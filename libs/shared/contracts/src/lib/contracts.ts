export type DependencyStatus = 'ready' | 'unavailable' | 'disabled' | 'busy';
export interface InferenceHealth {
  status: 'ready' | 'unavailable' | 'disabled';
  readiness:
    'ready' | 'cold' | 'warming' | 'unknown' | 'unavailable' | 'disabled';
}
export interface DependencyHealth {
  inference: InferenceHealth['status'];
  inferenceReadiness: InferenceHealth['readiness'];
  recognition: DependencyStatus;
  synthesis: DependencyStatus;
}
export interface ApiError {
  error: string;
}

export type SatelliteTurn = { sessionId: string } & (
  { message: string } | { reset: true }
);
export interface LightSummary {
  name: string;
  state: 'on' | 'off';
  percent?: number;
}
export interface SatelliteReply {
  feedback?: 'up' | 'down';
  lights?: LightSummary[];
  kind:
    | 'chat'
    | 'feedback'
    | 'lights.list'
    | 'lights.state'
    | 'clarify'
    | 'action'
    | 'reset'
    | 'unavailable';
  text: string;
  outcome?: ActionResult['outcome'];
  observed?: LightObservation;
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

export type AgentToolCall =
  | { tool: 'lights.list' | 'areas.list'; arguments: Record<string, never> }
  | { tool: 'lights.state' | 'lights.area'; arguments: { entityId: string } };
export type AgentRequest =
  | { message: string; mode?: 'home' }
  | { message: string; mode: 'chat'; sessionId?: string }
  | { endSession: string }
  | AgentToolCall;
export type AgentResponse =
  | { kind: 'chat'; text: string; sessionId?: string }
  | { kind: 'session.ended' }
  | { kind: 'lights.list'; entityIds: string[] }
  | { kind: 'areas.list'; areas: string[] }
  | { kind: 'lights.state'; light: LightState }
  | { kind: 'lights.area'; entityId: string; area: string | null };

export type LightingAction =
  | {
      tool: 'lights.on' | 'lights.off' | 'scenes.activate';
      arguments: { entityId: string };
    }
  | {
      tool: 'lights.brightness';
      arguments: { entityId: string; brightness: number };
    };
export type ActionRequest = LightingAction | { message: string };
export type LightObservation = { state: 'on' | 'off'; brightness?: number };
export type ActionResult = {
  tool: LightingAction['tool'];
  entityId: string;
  outcome: 'verified' | 'executed' | 'unknown' | 'not_executed';
  observed?: LightObservation;
};
