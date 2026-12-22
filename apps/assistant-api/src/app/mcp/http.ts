import {
  Client,
  StreamableHTTPClientTransport,
  type FetchLike,
} from '@modelcontextprotocol/client';
import type { HomeProvider } from '../home/home';
import { connectionOrigin, homeOrigin } from '../home/origin.ts';

export interface McpConnection {
  readonly endpoint: string;
  readonly bearer: string;
}

export type ReviewedRead = (
  client: Pick<Client, 'listTools' | 'callTool'>,
  entityId: string,
  signal: AbortSignal,
) => Promise<{ entityId: string; state: 'on' | 'off' }>;

const maxBytes = 256 * 1024;

// Only the main endpoint inherits Home Assistant's read-only settings.
function endpointFor(config: McpConnection) {
  const url = new URL(config.endpoint);
  if (
    homeOrigin(url.origin) + '/api/mcp' !== config.endpoint ||
    url.protocol !== 'http:' ||
    !/^[-A-Za-z0-9._~]{32,8192}$/.test(config.bearer)
  )
    throw Error('Invalid local MCP configuration');
  return url;
}

function localFetch(config: McpConnection, signal: AbortSignal): FetchLike {
  let remaining = maxBytes;
  return async (url, init) => {
    if (String(url) !== config.endpoint)
      throw Error('Unexpected MCP destination');
    const headers = new Headers(init?.headers);
    headers.set('authorization', 'Bearer ' + config.bearer);
    const response = await fetch(url, {
      ...init,
      headers,
      redirect: 'error',
      signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
    });
    if (!response.body) return response;
    const bounded = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          remaining -= chunk.byteLength;
          if (remaining < 0) throw Error('MCP response limit exceeded');
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(bounded, {
      status: response.status,
      headers: response.headers,
    });
  };
}

async function withConnection<T>(
  connection: McpConnection,
  endpoint: URL,
  caller: AbortSignal,
  run: (client: Client, signal: AbortSignal) => Promise<T>,
) {
  const stop = new AbortController();
  const signal = AbortSignal.any([
    caller,
    stop.signal,
    AbortSignal.timeout(5000),
  ]);
  signal.throwIfAborted();
  const destination = new URL(
    '/api/mcp',
    await connectionOrigin(endpoint.origin, signal),
  );
  const client = new Client({ name: 'home-assist', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(destination, {
    fetch: localFetch({ ...connection, endpoint: destination.href }, signal),
    onInsufficientScope: 'throw',
    requestInit: { redirect: 'error' },
    reconnectionOptions: {
      maxRetries: 0,
      initialReconnectionDelay: 1000,
      maxReconnectionDelay: 1000,
      reconnectionDelayGrowFactor: 1,
    },
  });
  try {
    await client.connect(transport, { signal, timeout: 5000 });
    return await run(client, signal);
  } finally {
    stop.abort();
    await client.close();
  }
}

// Catalog inspection is never a tool invocation or an authorization decision.
export async function inspectMcpCatalog(
  config: McpConnection,
  caller: AbortSignal,
) {
  const connection = { ...config };
  return withConnection(
    connection,
    endpointFor(connection),
    caller,
    async (client, signal) => {
      const result = await client.listTools({}, { signal, timeout: 5000 });
      if (result.nextCursor !== undefined || result.tools.length > 64)
        throw Error('Unreviewed MCP catalog');
      return result.tools.map((tool) => ({
        name: tool.name,
        inputSchema: tool.inputSchema,
        outputSchema: tool.outputSchema,
        readOnlyHint: tool.annotations?.readOnlyHint === true,
      }));
    },
  );
}

// One connection per read. Discovery and authorization run again on every turn.
export function createMcpLightReader(
  config: McpConnection,
  approvedId: string,
  read: ReviewedRead,
): Pick<HomeProvider, 'readLight'> {
  const connection = { ...config };
  const endpoint = endpointFor(connection);
  if (!/^light\.[a-z0-9_]{1,128}$/.test(approvedId))
    throw Error('Invalid approved light');
  return {
    async readLight(id, caller) {
      if (id !== approvedId) throw Error('MCP target denied');
      try {
        return await withConnection(
          connection,
          endpoint,
          caller,
          async (client, signal) => {
            const result = await read(client, id, signal);
            signal.throwIfAborted();
            if (
              result.entityId !== id ||
              (result.state !== 'on' && result.state !== 'off')
            )
              throw Error();
            return {
              entityId: id,
              state: result.state,
              brightness: null,
              area: null,
            };
          },
        );
      } catch {
        throw Error('MCP light state unavailable');
      }
    },
  };
}
