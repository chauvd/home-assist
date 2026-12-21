import { createServer, type Server } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { Settings, SettingsError, readLocal } from './settings';

export const managementPort = 39741;
export function operatorKey(path: string) {
  if (!isAbsolute(path))
    throw new SettingsError('ASSISTANT_OPERATOR_KEY_FILE must be absolute');
  const key = readLocal(path, 128).trim();
  if (!/^[0-9a-f]{64}$/.test(key))
    throw new SettingsError('Expected a 32-byte lowercase hex operator key');
  return key;
}

export function managementServer(settings: Settings, key: string) {
  const expected = Buffer.from('Bearer ' + key);
  const server = createServer(
    { maxHeaderSize: 2048, headersTimeout: 3000, requestTimeout: 5000 },
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json');
      const auth = Buffer.from(req.headers.authorization ?? '');
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
        res.writeHead(403).end('{}');
        return;
      }
      const action = req.url;
      if (
        req.method !== 'POST' ||
        req.headers.origin !== undefined ||
        req.headers['transfer-encoding'] ||
        Number(req.headers['content-length'] ?? 0) !== 0
      ) {
        res.writeHead(400).end('{}');
        return;
      }
      try {
        if (action === '/status') res.end(JSON.stringify(settings.status()));
        else if (action === '/plan') res.end(JSON.stringify(settings.plan()));
        else if (action === '/reload') {
          const result = settings.reload(
            String(req.headers['x-revision']),
            String(req.headers['x-digest']),
          );
          audit(result);
          res.end(JSON.stringify(result));
        } else res.writeHead(404).end('{}');
      } catch (error) {
        if (action === '/reload') audit(settings.status());
        res.writeHead(409).end(
          JSON.stringify({
            error:
              error instanceof SettingsError
                ? error.message
                : 'Configuration unavailable',
          }),
        );
      }
    },
  );
  server.maxConnections = 8;
  server.setTimeout(5000);
  return server;
}
function audit(result: ReturnType<Settings['status']>) {
  console.info(
    JSON.stringify({
      event: 'settings.reload',
      operator: 'local-operator',
      time: new Date().toISOString(),
      ...result,
    }),
  );
}

export class Management {
  private server?: Server;
  constructor(
    private readonly settings: Settings,
    private readonly key?: string,
  ) {}
  async onApplicationBootstrap() {
    if (!this.key) return;
    const server = (this.server = managementServer(this.settings, this.key));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(managementPort, '127.0.0.1', resolve);
    });
  }
  onModuleDestroy() {
    const server = this.server;
    if (!server) return;
    return new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
}
