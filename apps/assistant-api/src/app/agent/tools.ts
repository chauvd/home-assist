import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AgentResponse, AgentToolCall } from '@home-assist/contracts';
import { lightId } from '../home/home.config';
import type { HomeService } from '../home/home.module';

type ToolName = AgentToolCall['tool'];
type ToolResult = Extract<AgentResponse, { kind: ToolName }>;
interface ReadTool {
  description: string;
  run(
    home: HomeService,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<ToolResult>;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function entity(args: Record<string, unknown>) {
  if (
    Object.keys(args).length !== 1 ||
    typeof args.entityId !== 'string' ||
    !lightId.test(args.entityId)
  )
    throw new BadRequestException();
  return args.entityId;
}

// All tools require the reader guard. HomeService owns the entity policy,
// provider deadline and concurrency limit for every state/area lookup.
export const tools: ReadonlyMap<ToolName, ReadTool> = new Map<
  ToolName,
  ReadTool
>([
  [
    'areas.list',
    {
      description: 'List areas assigned to approved lights.',
      async run(home, args, signal) {
        if (Object.keys(args).length) throw new BadRequestException();
        return { kind: 'areas.list', areas: await home.listAreas(signal) };
      },
    },
  ],
  [
    'lights.list',
    {
      description: 'List the reader’s explicitly approved light IDs.',
      async run(home, args) {
        if (Object.keys(args).length) throw new BadRequestException();
        return { kind: 'lights.list', entityIds: home.approvedLights() };
      },
    },
  ],
  [
    'lights.state',
    {
      description: 'Read one approved light by exact ID.',
      async run(home, args, signal) {
        const light = await home.read(entity(args), signal);
        return { kind: 'lights.state', light };
      },
    },
  ],
  [
    'lights.area',
    {
      description: 'Resolve the assigned area of one approved light.',
      async run(home, args, signal) {
        const { entityId, area } = await home.read(entity(args), signal);
        return { kind: 'lights.area', entityId, area };
      },
    },
  ],
]);

type Intent =
  | { kind: 'chat'; message: string; sessionId?: string }
  | { kind: 'session.end'; sessionId: string }
  | { kind: 'tool'; name: ToolName; args: Record<string, unknown> };
function invoke(name: unknown, args: unknown): Intent {
  if (typeof name !== 'string' || !object(args))
    throw new BadRequestException();
  for (const key of tools.keys())
    if (key === name) return { kind: 'tool', name: key, args };
  throw new ForbiddenException();
}

function sessionId(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      value,
    )
  )
    throw new BadRequestException();
  return value;
}

export function route(input: unknown): Intent {
  if (!object(input)) throw new BadRequestException();
  const keys = Object.keys(input);
  if (keys.length === 1 && keys[0] === 'endSession')
    return { kind: 'session.end', sessionId: sessionId(input.endSession) };
  if (keys.length === 2 && keys.includes('tool') && keys.includes('arguments'))
    return invoke(input.tool, input.arguments);
  if (
    keys.some(
      (k) =>
        k !== 'message' &&
        k !== 'mode' &&
        !(input.mode === 'chat' && k === 'sessionId'),
    ) ||
    typeof input.message !== 'string' ||
    !input.message.trim() ||
    input.message.length > 4096
  )
    throw new BadRequestException();
  const message = input.message.trim();
  if (input.mode === 'chat')
    return {
      kind: 'chat',
      message,
      sessionId:
        input.sessionId === undefined || input.sessionId === 'new'
          ? input.sessionId
          : sessionId(input.sessionId),
    };
  if (input.mode !== undefined && input.mode !== 'home')
    throw new BadRequestException();
  if (/^list areas[?.]?$/i.test(message)) return invoke('areas.list', {});
  if (/^list (?:approved )?lights[?.]?$/i.test(message))
    return invoke('lights.list', {});
  const match =
    /^(?:(?:what is the )?state of |status of |(?:what is the )?area of |where is )(light\.[a-z0-9_]{1,128})[?.]?$/i.exec(
      message,
    );
  if (!match) throw new ForbiddenException();
  return invoke(
    /^(where is |(?:what is the )?area of )/i.test(message)
      ? 'lights.area'
      : 'lights.state',
    { entityId: match[1].toLowerCase() },
  );
}
