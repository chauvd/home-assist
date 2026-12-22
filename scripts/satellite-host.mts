import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import {
  grantHousehold,
  provision,
} from '../apps/assistant-api/src/app/clients/registry.ts';

const root = resolve('private/satellite');
const registry = resolve(root, 'registry');
const credentials = resolve(root, 'credentials');
const reader = resolve(root, 'reader.key');
const action = process.argv[2] ?? 'start';

async function run() {
  if (action === 'start') {
    const file = resolve('private/satellite.env');
    if (existsSync(file)) {
      const env = parseEnv(readFileSync(file, 'utf8'));
      for (const [key, value] of Object.entries(env)) {
        if (
          !/^(HOME_ASSISTANT_(URL|APPROVED_LIGHTS|TOKEN_FILE|WRITABLE_LIGHTS)|ASSISTANT_(CONFIG_FILE|OPERATOR_KEY_FILE|LIGHT_ALIASES|WRITER_KEY_FILE|SATELLITE_MCP|BROWSER_LIGHTS|BROWSER_LIGHT_WRITES|BROWSER_PORT)|LIGHT_(VERIFY_TIMEOUT_MS|VERIFY_INTERVAL_MS|BRIGHTNESS_TOLERANCE)|WHISPER_LANGUAGE|OLLAMA_(CHAT_MODEL|BASE_URL)|PORT)$/.test(
            key,
          )
        )
          throw Error('Unsupported host setting');
        process.env[key] = value;
      }
    }
    process.env.API_BIND_HOST = '127.0.0.1';
    if (process.env.ASSISTANT_CONFIG_FILE)
      process.env.ASSISTANT_CONFIG_FILE = resolve(
        process.env.ASSISTANT_CONFIG_FILE,
      );
    if (process.env.ASSISTANT_OPERATOR_KEY_FILE)
      process.env.ASSISTANT_OPERATOR_KEY_FILE = resolve(
        process.env.ASSISTANT_OPERATOR_KEY_FILE,
      );
    process.env.PORT ??= '3100';
    process.env.ASSISTANT_CLIENT_REGISTRY = registry;
    if (process.env.ASSISTANT_WRITER_KEY_FILE) {
      process.env.ASSISTANT_WRITER_KEY_FILE = resolve(
        process.env.ASSISTANT_WRITER_KEY_FILE,
      );
    }
    if (process.env.ASSISTANT_SATELLITE_MCP === 'true') {
      process.env.ASSISTANT_CLIENT_KEY_FILE = reader;
      process.env.HOME_ASSISTANT_TOKEN_FILE = resolve(
        process.env.HOME_ASSISTANT_TOKEN_FILE ?? 'private/ha.token',
      );
    }
    await import('../dist/apps/assistant-api/main.js');
    return;
  }
  if (action === 'writer-key') {
    writeFileSync(
      resolve(root, 'writer.key'),
      randomBytes(32).toString('hex'),
      { flag: 'wx', mode: 0o600 },
    );
    console.log('Created a separate host writer key.');
  } else if (action === 'init') {
    for (const dir of [root, registry, credentials])
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!existsSync(reader))
      writeFileSync(reader, randomBytes(32).toString('hex'), {
        flag: 'wx',
        mode: 0o600,
      });
    console.log('Workstation ' + provision(registry, credentials, 'ensure'));
  } else if (action === 'rotate' || action === 'revoke') {
    console.log('Workstation ' + provision(registry, credentials, action));
  } else if (action === 'chat' || action === 'read' || action === 'write') {
    grantHousehold(registry, action);
    console.log('Workstation grant updated: ' + action);
  } else throw Error('Invalid action');
}
run().catch(() => {
  console.error(
    'Satellite host setup failed. Check the API build, local configuration and credential provisioning.',
  );
  process.exitCode = 1;
});
