// Migrate only the existing single-light deployment. Never copy key material
// or unrelated process settings into the container environment.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { connectionOrigin } from '../apps/assistant-api/src/app/home/origin.ts';

async function prepare() {
  const source = parseEnv(readFileSync('private/satellite.env', 'utf8'));
  const id = source.HOME_ASSISTANT_APPROVED_LIGHTS;
  const aliases = source.ASSISTANT_LIGHT_ALIASES ?? '';
  const flag = process.argv[2] ?? '--deterministic';
  if (
    !['--select-reads', '--deterministic'].includes(flag) ||
    process.argv.length > 3 ||
    !id ||
    !/^light\.[a-z0-9_]{1,128}$/.test(id) ||
    source.HOME_ASSISTANT_WRITABLE_LIGHTS !== id ||
    source.ASSISTANT_SATELLITE_MCP !== 'true' ||
    source.ASSISTANT_BROWSER_LIGHTS !== 'true' ||
    !['true', 'false'].includes(
      source.ASSISTANT_BROWSER_LIGHT_WRITES ?? 'false',
    ) ||
    (source.HOME_ASSISTANT_TOKEN_FILE ?? 'private/ha.token') !==
      'private/ha.token' ||
    source.ASSISTANT_WRITER_KEY_FILE !== 'private/satellite/writer.key' ||
    /\p{Cc}/u.test(aliases)
  )
    throw Error();
  const origin = await connectionOrigin(
    source.HOME_ASSISTANT_URL ?? '',
    AbortSignal.timeout(5000),
  );
  if (!origin.startsWith('http://') || new URL(origin).hostname === '127.0.0.1')
    throw Error();
  const values = {
    HOME_ASSISTANT_URL: origin,
    HOME_ASSISTANT_APPROVED_LIGHTS: id,
    HOME_ASSISTANT_WRITABLE_LIGHTS: id,
    ASSISTANT_LIGHT_ALIASES: aliases,
    ASSISTANT_BROWSER_LIGHTS: 'true',
    ASSISTANT_BROWSER_LIGHT_WRITES:
      source.ASSISTANT_BROWSER_LIGHT_WRITES ?? 'false',
    ASSISTANT_MCP_SELECTION: String(flag === '--select-reads'),
  };
  writeFileSync(
    'private/compose-haos.env',
    Object.entries(values)
      .map(([key, value]) => key + '=' + value + '\n')
      .join(''),
    { mode: 0o600, flag: 'wx' },
  );
}
prepare().catch(() => {
  console.error(
    'Check the single-light host settings, LAN resolution and whether private/compose-haos.env already exists.',
  );
  process.exitCode = 1;
});
