import { expect, it, vi } from 'vitest';
import { discoverReads } from './catalog';
const signal = new AbortController().signal;
function provider(id: string) {
  const tool = {
    name: 'read',
    inputSchema: { type: 'object' as const },
    annotations: { readOnlyHint: true },
  };
  const client = {
    listTools: vi.fn(async () => ({ tools: [tool] })),
    callTool: vi.fn(async () => ({
      content: [{ type: 'text' as const, text: id }],
    })),
  };
  return {
    id,
    client,
    tool,
    policies: [
      {
        name: 'read',
        accepts: () => true,
        arguments: { scope: 'fixed' },
        decode: (value: string) => value,
      },
    ],
  };
}
it('separates same-name tools and permits one call per catalog', async () => {
  const a = provider('a'),
    b = provider('b');
  const catalog = await discoverReads([a, b], signal);
  expect(catalog.tools).toEqual(['a:read', 'b:read']);
  await expect(catalog.execute('b:read')).resolves.toBe('b');
  await expect(catalog.execute('a:read')).rejects.toThrow();
  expect(a.client.callTool).not.toHaveBeenCalled();
});
it('refreshes without stale tools and isolates unavailable and duplicate providers', async () => {
  const a = provider('a'),
    b = provider('b');
  a.client.listTools.mockRejectedValueOnce(Error());
  expect((await discoverReads([a, b], signal)).tools).toEqual(['b:read']);
  b.tool.annotations.readOnlyHint = false;
  const refreshed = await discoverReads([a, b], signal);
  expect(refreshed.tools).toEqual(['a:read']);
  await expect(refreshed.execute('b:read')).rejects.toThrow();
  a.client.listTools.mockResolvedValueOnce({ tools: [a.tool, a.tool] });
  expect((await discoverReads([a], signal)).tools).toEqual([]);
  await expect(discoverReads([a, a], signal)).rejects.toThrow();
});
it('aborts between listing and execution', async () => {
  const a = provider('a'),
    c = new AbortController();
  const catalog = await discoverReads([a], c.signal);
  c.abort();
  await expect(catalog.execute('a:read')).rejects.toThrow();
  expect(a.client.callTool).not.toHaveBeenCalled();
});
