import { readLight, reviewTool, withPracticeServer } from './client.mts';

const [mode = 'read'] = process.argv.slice(2);
try {
  if (!['read', 'list', 'deny'].includes(mode))
    throw Error('Choose read, list or deny.');
  await withPracticeServer(async (client) => {
    console.log('1. Connected to the local practice server over stdio.');
    if (mode === 'list') {
      const tools = await client.listTools({}, { timeout: 5000 });
      console.log('2. tools/list');
      console.log(JSON.stringify(reviewTool(tools), null, 2));
      return;
    }
    const entityId = mode === 'deny' ? 'light.other' : 'light.demo_desk';
    console.log('2. Agent request: lights.state for ' + entityId);
    const light = await readLight(
      client,
      { tool: 'lights.state', arguments: { entityId } },
      AbortSignal.timeout(10000),
      (tool) => {
        console.log(
          '3. tools/list: reviewed ' + tool.name + ' and both schemas.',
        );
        console.log(
          '4. tools/call: ' + tool.name + ' ' + JSON.stringify({ entityId }),
        );
      },
    );
    console.log('5. Validated structured result: ' + JSON.stringify(light));
    console.log('6. The simulated desk light is ' + light.state + '.');
  });
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Practice request failed.',
  );
  process.exitCode = 1;
}
