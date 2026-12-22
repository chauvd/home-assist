import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { AgentToolCall } from '@home-assist/contracts';

// This describes what we reviewed locally, independently of what the server offers.
const target = z.literal('light.demo_desk');
const input = z.strictObject({ entityId: target });
const output = z.strictObject({
  entityId: target,
  state: z.enum(['on', 'off']),
});
const toolName = 'read_light';

export async function withPracticeServer<T>(
  run: (client: Client) => Promise<T>,
) {
  const client = new Client({ name: 'practice-agent', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./server.mts', import.meta.url))],
    maxBufferSize: 65536,
  });
  try {
    await client.connect(transport, { timeout: 10000 });
    return await run(client);
  } finally {
    await client.close();
  }
}

export function reviewTool(list: Awaited<ReturnType<Client['listTools']>>) {
  const [tool] = list.tools;
  if (
    list.nextCursor !== undefined ||
    list.tools.length !== 1 ||
    tool.name !== toolName ||
    !isDeepStrictEqual(tool.inputSchema, z.toJSONSchema(input)) ||
    !isDeepStrictEqual(tool.outputSchema, z.toJSONSchema(output))
  ) {
    throw Error('Unreviewed tool or schema. No tool called.');
  }
  return tool;
}

export async function readLight(
  client: Pick<Client, 'listTools' | 'callTool'>,
  request: AgentToolCall,
  signal: AbortSignal,
  show?: (tool: ReturnType<typeof reviewTool>) => void,
) {
  if (
    request.tool !== 'lights.state' ||
    !input.safeParse(request.arguments).success
  )
    throw Error(
      'Only lights.state for light.demo_desk is permitted. No tool called.',
    );
  const options = { signal, timeout: 5000 };
  signal.throwIfAborted();
  const tool = reviewTool(await client.listTools({}, options));
  show?.(tool);
  signal.throwIfAborted();
  const result = await client.callTool(
    { name: toolName, arguments: { entityId: target.value } },
    options,
  );
  const light = output.safeParse(result.structuredContent);
  if (result.isError || !light.success)
    throw Error('Light state unknown. Invalid tool result.');
  return light.data;
}
