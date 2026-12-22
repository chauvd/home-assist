import { expect, it, vi } from 'vitest';
import { readLight, withPracticeServer } from './client.mts';

const request = {
  tool: 'lights.state',
  arguments: { entityId: 'light.demo_desk' },
} as const;

it('discovers and reads a simulated light through a real stdio connection', async () => {
  await withPracticeServer(async (client) => {
    await expect(
      readLight(client, request, AbortSignal.timeout(5000)),
    ).resolves.toEqual({ entityId: 'light.demo_desk', state: 'on' });
    const rejected = await client.callTool(
      { name: 'read_light', arguments: { entityId: 'light.other' } },
      { timeout: 5000 },
    );
    expect(rejected.isError).toBe(true);
  });
}, 15000);

it('rejects an unapproved target, operation or cancelled request before discovery', async () => {
  const client = { listTools: vi.fn(), callTool: vi.fn() };
  const signal = new AbortController().signal;
  await expect(
    readLight(
      client,
      { ...request, arguments: { entityId: 'light.other' } },
      signal,
    ),
  ).rejects.toThrow('No tool called');
  await expect(
    readLight(client, { ...request, tool: 'lights.area' }, signal),
  ).rejects.toThrow('No tool called');
  await expect(
    readLight(client, request, AbortSignal.abort()),
  ).rejects.toThrow();
  expect(client.listTools).not.toHaveBeenCalled();
  expect(client.callTool).not.toHaveBeenCalled();
});

it('rejects schema drift, unexpected tools, pagination and untrusted results', async () => {
  await withPracticeServer(async (client) => {
    const list = await client.listTools({}, { timeout: 5000 });
    const [tool] = list.tools;
    const fake = { listTools: vi.fn(), callTool: vi.fn() };
    const signal = new AbortController().signal;
    for (const change of [
      { tools: [{ ...tool, inputSchema: { type: 'object' } }] },
      { tools: [{ ...tool, outputSchema: undefined }] },
      { tools: [tool, { ...tool, name: 'write_light' }] },
      { ...list, nextCursor: 'more' },
    ]) {
      fake.listTools.mockResolvedValueOnce(change);
      await expect(readLight(fake, request, signal)).rejects.toThrow(
        'Unreviewed',
      );
    }
    expect(fake.callTool).not.toHaveBeenCalled();
    fake.listTools.mockResolvedValue(list);
    for (const reply of [
      { content: [{ type: 'text', text: 'Light is on' }] },
      { structuredContent: { entityId: 'light.other', state: 'on' } },
      {
        structuredContent: {
          entityId: 'light.demo_desk',
          state: 'on',
          extra: 'private',
        },
      },
      {
        isError: true,
        structuredContent: { entityId: 'light.demo_desk', state: 'on' },
      },
    ]) {
      fake.callTool.mockResolvedValueOnce(reply);
      await expect(readLight(fake, request, signal)).rejects.toThrow('unknown');
    }
  });
}, 15000);
