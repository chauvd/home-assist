import type { Client } from '@modelcontextprotocol/client';

type Session = Pick<Client, 'listTools' | 'callTool'>;
export interface ReadPolicy<T> {
  readonly name: string;
  readonly accepts: (schema: unknown) => boolean;
  readonly arguments: Readonly<Record<string, string>>;
  readonly decode: (text: string) => T;
}
export interface ReadProvider<T> {
  readonly id: string;
  readonly client: Session;
  readonly policies: readonly ReadPolicy<T>[];
}

// One bounded, per-turn catalog. Only operator-supplied policies can create
// handles. Never copy descriptions or arguments from a remote tool to a model.
export async function discoverReads<T>(
  providers: readonly ReadProvider<T>[],
  signal: AbortSignal,
) {
  if (
    providers.length > 4 ||
    new Set(providers.map((p) => p.id)).size !== providers.length
  )
    throw Error('Invalid MCP providers');
  const options = { signal, timeout: 5000 };
  signal.throwIfAborted();
  const catalogs = await Promise.allSettled(
    providers.map(async (provider) => {
      if (!/^[a-z][a-z0-9_-]{0,31}$/.test(provider.id))
        throw Error('Invalid provider');
      const { tools, nextCursor } = await provider.client.listTools(
        {},
        options,
      );
      if (
        nextCursor !== undefined ||
        tools.length > 64 ||
        new Set(tools.map((t) => t.name)).size !== tools.length
      )
        throw Error('Invalid catalog');
      const reviewed = new Map<string, ReadPolicy<T>>();
      for (const policy of provider.policies) {
        const tool = tools.find((t) => t.name === policy.name);
        if (
          !tool ||
          tool.annotations?.readOnlyHint !== true ||
          tool.outputSchema !== undefined ||
          !policy.accepts(tool.inputSchema)
        )
          continue;
        if (reviewed.has(policy.name)) throw Error('Conflicting policies');
        reviewed.set(policy.name, policy);
      }
      return { provider, reviewed };
    }),
  );
  signal.throwIfAborted();
  const available = new Map<string, () => Promise<T>>();
  for (const result of catalogs) {
    if (result.status !== 'fulfilled') continue;
    const { provider, reviewed } = result.value;
    for (const [name, policy] of reviewed) {
      available.set(provider.id + ':' + name, async () => {
        signal.throwIfAborted();
        const reply = await provider.client.callTool(
          { name, arguments: { ...policy.arguments } },
          options,
        );
        signal.throwIfAborted();
        const part = reply.content[0];
        if (
          reply.isError ||
          reply.structuredContent !== undefined ||
          reply.content.length !== 1 ||
          part?.type !== 'text' ||
          part.text.length > 8192
        )
          throw Error('Invalid MCP result');
        return policy.decode(part.text);
      });
    }
  }
  let used = false;
  return {
    tools: [...available.keys()] as readonly string[],
    async execute(key: string) {
      const invoke = available.get(key);
      if (!invoke || used) throw Error('MCP read denied');
      used = true;
      return invoke();
    },
  };
}
