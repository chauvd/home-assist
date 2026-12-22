import { McpServer } from '@modelcontextprotocol/server';

import { z } from 'zod';

// Fictional fixture. No credentials, network or device drivers.
const lamp = { entityId: 'light.demo_desk', state: 'on' } as const;
export function createLampServer() {
  const server = new McpServer({ name: 'practice-home', version: '1.0.0' });

  server.registerTool(
    'read_light',
    {
      description: 'Read the state of the simulated desk light.',
      inputSchema: z.strictObject({ entityId: z.literal(lamp.entityId) }),
      outputSchema: z.strictObject({
        entityId: z.literal(lamp.entityId),
        state: z.enum(['on', 'off']),
      }),
      annotations: { readOnlyHint: true },
    },
    () => ({
      content: [
        {
          type: 'text',
          text: 'The simulated desk light is ' + lamp.state + '.',
        },
      ],
      structuredContent: { ...lamp },
    }),
  );

  return server;
}
