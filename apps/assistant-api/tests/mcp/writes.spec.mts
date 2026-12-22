import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ActionService } from '../../src/app/agent/action.controller';

const id = 'light.demo_desk';

it.each([
  ['on', 'verified'],
  ['off', 'executed'],
  ['lost', 'unknown'],
] as const)(
  'evaluates a simulated command with %s feedback',
  async (feedback, outcome) => {
    const server = new McpServer({ name: 'fake-switch', version: '1' });
    const client = new Client({ name: 'test-agent', version: '1' });
    const [local, remote] = InMemoryTransport.createLinkedPair();
    const apply = vi.fn();
    const readState = vi.fn(async () => feedback);
    server.registerTool(
      'switch_on',
      {
        inputSchema: z.strictObject({ entityId: z.literal(id) }),
      },
      () => {
        apply();
        if (feedback === 'lost') throw Error('Acknowledgment lost');
        return { content: [{ type: 'text', text: 'accepted' }] };
      },
    );
    const service = new ActionService(
      {
        origin: 'https://example.invalid',
        token: '',
        client: '',
        approved: new Set([id]),
        writer: { key: '', lights: new Set([id]), scenes: new Set<string>() },
      },
      {
        async execute(action, signal) {
          const reply = await client.callTool(
            { name: 'switch_on', arguments: action.arguments },
            { signal },
          );
          if (reply.isError) return { outcome: 'unknown' };
          return {
            outcome: (await readState()) === 'on' ? 'verified' : 'executed',
          };
        },
      },
    );
    const request = (target: string) =>
      service.execute(
        { message: 'turn on ' + target },
        AbortSignal.timeout(3000),
        'simulation',
      );
    try {
      await server.connect(remote);
      await client.connect(local);
      await expect(request('light.other')).rejects.toMatchObject({
        status: 403,
      });
      expect(apply).not.toHaveBeenCalled();
      await expect(request(id)).resolves.toMatchObject({ outcome });
      expect(apply).toHaveBeenCalledTimes(1);
      expect(readState).toHaveBeenCalledTimes(feedback === 'lost' ? 0 : 1);
    } finally {
      service.onModuleDestroy();
      await client.close();
      await server.close();
    }
  },
);
