import { lstat, readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { inspectMcpCatalog } from '../apps/assistant-api/src/app/mcp/http.mts';
import { homeOrigin } from '../apps/assistant-api/src/app/home/origin.ts';

// Explicit operator command. No automatic env-file loading or endpoint discovery.
async function inspect() {
  const file = process.env.HOME_ASSISTANT_TOKEN_FILE;
  const origin = homeOrigin(process.env.HOME_ASSISTANT_URL ?? '');
  if (!file || !isAbsolute(file) || !origin.startsWith('http://'))
    throw Error();
  const info = await lstat(file);
  if (!info.isFile() || info.size > 8194) throw Error();
  const tools = await inspectMcpCatalog(
    {
      endpoint: origin + '/api/mcp',
      bearer: (await readFile(file, 'utf8')).trim(),
    },
    AbortSignal.timeout(5000),
  );
  // Skip descriptions, schema values and server instructions, which can contain household data.
  const summary = tools.map(
    ({ name, inputSchema, outputSchema, readOnlyHint }) => ({
      name: /^[A-Za-z0-9_.-]{1,64}$/.test(name) ? name : '[unrecognized]',
      readOnlyHint,
      inputs: Object.keys(inputSchema.properties ?? {}).length,
      hasOutputSchema: !!outputSchema,
    }),
  );
  console.log(JSON.stringify(summary));
}
inspect().catch(() => {
  console.error(
    'Catalog unavailable. Check the local HTTP origin, private token file and MCP settings.',
  );
  process.exitCode = 1;
});
