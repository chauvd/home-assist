import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { Settings } from '../configuration/settings';
import { WRITER } from '../home/home';
import { HOME_CONFIG } from '../home/home.config';
import { LANGUAGE_MODEL } from '../inference/language-model';
import { SATELLITE_LIGHTS } from '../mcp/satellite-lights';
import { AccountStore } from '../persistence/account-store';
import { ActionService } from './action.controller';
import { AgentService } from './agent.service';
import { SatelliteService } from './satellite.service';

// home-v1. Keep the second home and its wording out of prompt development.
const homes = [
  {
    split: 'development',
    name: 'Orchid',
    alias: 'reading nook',
    other: 'Fern',
    list: 'List lights',
    question: 'Is the reading nook light on?',
    dim: 'Dim it to 50 percent',
    percent: 50,
    raw: 128,
  },
  {
    split: 'holdout',
    name: 'Quartz',
    alias: 'loft',
    other: 'Jasper',
    list: 'What lights do I have?',
    question: 'Is the loft light off?',
    dim: 'Set it to 25%',
    percent: 25,
    raw: 64,
  },
];

it.each(homes)(
  'home-v1 $split preserves readings and respects write grants',
  async (home) => {
    const id = 'light.' + home.name.toLowerCase();
    const lights = [
      { id, name: home.name, aliases: [home.alias] },
      {
        id: 'light.' + home.other.toLowerCase(),
        name: home.other,
        aliases: [],
      },
    ];
    const state = vi.fn(async (key: string) =>
      key === id ? { state: 'on', brightness: 85 } : { state: 'off' },
    );
    const lookup = vi.fn(async () => ({ lights, state }));
    const execute = vi.fn();
    // Deliberately wrong model output must never change a fact or invent success.
    const summarizeLight = vi.fn(async () => 'I turned every light off.');
    const module = await Test.createTestingModule({
      providers: [
        SatelliteService,
        ActionService,
        { provide: Settings, useValue: { phrases: undefined } },
        { provide: AgentService, useValue: {} },
        { provide: AccountStore, useValue: {} },
        { provide: LANGUAGE_MODEL, useValue: { summarizeLight } },
        { provide: SATELLITE_LIGHTS, useValue: { lookup } },
        { provide: WRITER, useValue: { execute } },
        {
          provide: HOME_CONFIG,
          useValue: { writer: { lights: new Set([id]), scenes: new Set() } },
        },
      ],
    }).compile();
    try {
      const satellite = module.get(SatelliteService);
      for (let run = 0; run < 3; run++) {
        lookup.mockClear();
        execute.mockClear();
        summarizeLight.mockClear();
        const sessionId = randomUUID();
        const ask = (message: string, write = true) =>
          satellite.turn(
            { sessionId, message },
            {
              id: 'fixture',
              revision: 'v1',
              scopes: write ? ['home.read', 'home.write'] : ['home.read'],
              stillAuthorized: async () => true,
            },
            AbortSignal.timeout(3000),
            randomUUID(),
          );
        await expect(
          ask('Turn on the ' + home.name + ' light', false),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(lookup).not.toHaveBeenCalled();
        await expect(
          ask('Turn on the ' + home.other + ' light'),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(await ask('Turn on the missing light')).toMatchObject({
          kind: 'clarify',
        });
        const list = await ask(home.list);
        expect(list.text).toBe('One of your 2 lights is on.');
        expect(list.lights).toHaveLength(2);
        expect(list.lights).toEqual(
          expect.arrayContaining([
            { name: home.name, state: 'on', percent: 33 },
            { name: home.other, state: 'off' },
          ]),
        );
        expect(await ask(home.question)).toMatchObject({
          kind: 'lights.state',
          text: home.name + ' is on at 33%.',
        });
        expect(execute).not.toHaveBeenCalled();
        execute.mockResolvedValueOnce({
          outcome: 'verified',
          observed: { state: 'on', brightness: home.raw },
        });
        expect(await ask(home.dim)).toMatchObject({
          outcome: 'verified',
          text: home.name + ' is now set to ' + home.percent + '%.',
        });
        expect(execute.mock.calls[0][0]).toEqual({
          tool: 'lights.brightness',
          arguments: { entityId: id, brightness: home.raw },
        });
        execute.mockResolvedValueOnce({
          outcome: 'executed',
          observed: { state: 'on', brightness: 85 },
        });
        expect(await ask('Turn it off')).toMatchObject({
          outcome: 'executed',
          text: 'Command sent, but the new state could not be verified. Home Assistant last reported on at 33%.',
        });
        expect(execute).toHaveBeenCalledTimes(2);
        expect(execute.mock.calls[1][0]).toEqual({
          tool: 'lights.off',
          arguments: { entityId: id },
        });
        expect(summarizeLight).toHaveBeenCalledTimes(3);
      }
    } finally {
      await module.close();
    }
  },
);
