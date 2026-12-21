import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { LightingAction } from '@home-assist/contracts';
import { lightId, sceneId } from '../home/home.config';
import { record } from '../home/home';

export function parseAction(input: unknown): LightingAction {
  if (!record(input)) throw new BadRequestException();
  if (Object.keys(input).length === 1 && typeof input.message === 'string') {
    const message = input.message.trim();
    if (!message || input.message.length > 256) throw new BadRequestException();
    const power = /^turn (on|off) (light\.[a-z0-9_]{1,128})$/.exec(message);
    if (power)
      return {
        tool: power[1] === 'on' ? 'lights.on' : 'lights.off',
        arguments: { entityId: power[2] },
      };
    const level =
      /^set (light\.[a-z0-9_]{1,128}) brightness to ([1-9]\d{0,2})$/.exec(
        message,
      );
    if (level && Number(level[2]) <= 255)
      return {
        tool: 'lights.brightness',
        arguments: { entityId: level[1], brightness: Number(level[2]) },
      };
    const scene = /^activate (scene\.[a-z0-9_]{1,128})$/.exec(message);
    if (scene)
      return { tool: 'scenes.activate', arguments: { entityId: scene[1] } };
    throw new ForbiddenException();
  }
  const { tool, arguments: args } = input;
  if (
    Object.keys(input).length !== 2 ||
    typeof tool !== 'string' ||
    !record(args) ||
    typeof args.entityId !== 'string'
  )
    throw new BadRequestException();
  const { entityId, brightness } = args;
  const count = Object.keys(args).length;
  switch (tool) {
    case 'lights.on':
    case 'lights.off':
      if (count !== 1 || !lightId.test(entityId))
        throw new BadRequestException();
      return { tool, arguments: { entityId } };
    case 'lights.brightness':
      if (
        count !== 2 ||
        !lightId.test(entityId) ||
        typeof brightness !== 'number' ||
        !Number.isInteger(brightness) ||
        brightness < 1 ||
        brightness > 255
      )
        throw new BadRequestException();
      return { tool, arguments: { entityId, brightness } };
    case 'scenes.activate':
      if (count !== 1 || !sceneId.test(entityId))
        throw new BadRequestException();
      return { tool, arguments: { entityId } };
    default:
      throw new ForbiddenException();
  }
}
