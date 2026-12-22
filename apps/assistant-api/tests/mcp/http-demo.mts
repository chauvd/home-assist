import { createMcpLightReader } from '../../src/app/mcp/http.mts';
import { readLight } from './client.mts';
import { startLampServer } from './http-server.mts';

const server = await startLampServer();
const mode = process.argv[2] ?? 'read';
try {
  if (!['read', 'deny', 'unauthorized'].includes(mode))
    throw Error('Choose read, deny or unauthorized.');
  console.log('1. Listening on ' + server.connection.endpoint);
  const connection = { ...server.connection };
  if (mode === 'unauthorized') connection.bearer = '0'.repeat(64);
  const reader = createMcpLightReader(
    connection,
    'light.demo_desk',
    (client, entityId, signal) =>
      readLight(
        client,
        { tool: 'lights.state', arguments: { entityId } },
        signal,
      ),
  );
  console.log('2. Reading one simulated light over authenticated HTTP.');
  const id = mode === 'deny' ? 'light.other' : 'light.demo_desk';
  const light = await reader.readLight(id, AbortSignal.timeout(5000));
  console.log('3. Normalized result: ' + JSON.stringify(light));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Read failed');
  process.exitCode = 1;
} finally {
  console.log(
    'Accepted MCP methods: ' + (server.methods.join(' -> ') || 'none'),
  );
  await server.close();
}
