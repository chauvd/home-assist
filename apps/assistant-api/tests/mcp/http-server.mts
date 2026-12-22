import { createMcpHandler } from '@modelcontextprotocol/server';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createLampServer } from './lamp.mts';

// A disposable HTTP fixture. No application credentials or persistent ports.
export async function startLampServer() {
  const handler = createMcpHandler(createLampServer);
  const bearer = randomBytes(32).toString('hex');
  const methods: string[] = [];
  const server = createServer({ requestTimeout: 5000 }, async (req, res) => {
    try {
      if (
        req.headers.host !== host ||
        req.headers.origin ||
        req.url !== '/api/mcp'
      ) {
        res.writeHead(403).end();
        return;
      }
      if (req.headers.authorization !== 'Bearer ' + bearer) {
        res.writeHead(401).end();
        return;
      }
      if (req.method !== 'POST') {
        res.writeHead(405).end();
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString('utf8');
      const rpc: unknown = JSON.parse(body);
      if (
        rpc &&
        typeof rpc === 'object' &&
        'method' in rpc &&
        typeof rpc.method === 'string'
      )
        methods.push(rpc.method);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers))
        if (typeof value === 'string') headers.set(key, value);
      const reply = await handler.fetch(
        new Request(endpoint, { method: 'POST', headers, body }),
      );
      res.writeHead(reply.status, Object.fromEntries(reply.headers.entries()));
      res.end(Buffer.from(await reply.arrayBuffer()));
    } catch {
      res.writeHead(400).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw Error('Missing practice server port');
  const host = '127.0.0.1:' + address.port;
  const endpoint = 'http://' + host + '/api/mcp';
  return {
    connection: { endpoint, bearer },
    methods,
    async close() {
      server.close();
      server.closeAllConnections();
      await handler.close();
    },
  };
}
