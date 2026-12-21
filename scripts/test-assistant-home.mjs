// Explicit, read-only check through the host API. Never loads a Home Assistant token.
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

async function check() {
  const file = process.env.ASSISTANT_CLIENT_KEY_FILE;
  const port = process.env.PORT ?? '3000';
  const id = process.argv[2];
  if (
    !file ||
    !isAbsolute(file) ||
    !/^[1-9]\d{0,4}$/.test(port) ||
    Number(port) > 65535 ||
    !/^light\.[a-z0-9_]{1,128}$/.test(id ?? '')
  ) {
    throw Error(
      'Set ASSISTANT_CLIENT_KEY_FILE and specify one approved light ID.',
    );
  }
  const key = (await readFile(file, 'utf8')).trim();
  if (!/^[0-9a-f]{64}$/.test(key)) throw Error('Invalid client key');
  async function get(path) {
    const response = await fetch(
      'http://127.0.0.1:' + port + '/api/home/' + path,
      {
        headers: { Authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(7000),
        redirect: 'error',
      },
    );
    if (!response.ok) {
      console.error('API returned HTTP ' + response.status);
      throw Error();
    }
    return response.json();
  }
  const health = await get('health');
  if (health.status !== 'ready') throw Error();
  console.log('Home Assistant REST and WebSocket checks passed.');
  const light = await get('lights/' + id);
  if (
    light.entityId !== id ||
    !['on', 'off', 'unknown', 'unavailable'].includes(light.state) ||
    !(light.area === null || typeof light.area === 'string') ||
    !(
      light.brightness === null ||
      (Number.isInteger(light.brightness) &&
        light.brightness >= 0 &&
        light.brightness <= 255)
    )
  )
    throw Error();
  console.log(
    'Light state received. ' +
      (light.area === null ? 'No assigned area.' : 'Area resolved.'),
  );
}
check().catch(() => {
  console.error(
    'Read check failed. Verify the host API, credential files, approved light ID and Home Assistant connectivity.',
  );
  process.exitCode = 1;
});
