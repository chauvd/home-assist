import { isAbsolute } from 'node:path';
import { readLocal, SettingsError } from '../configuration/settings';
import { operatorKey } from '../configuration/management';

export const lightId = /^light\.[a-z0-9_]{1,128}$/;
export const sceneId = /^scene\.[a-z0-9_]{1,128}$/;
function targets(raw: string, pattern: RegExp) {
  const values = raw.split(',').map((value) => value.trim());
  if (
    values.length > 128 ||
    values.some((id) => !pattern.test(id)) ||
    new Set(values).size !== values.length
  )
    throw new SettingsError('Invalid lighting write allowlist');
  return new Set(values);
}
export function homeConfig(env: NodeJS.ProcessEnv) {
  const {
    HOME_ASSISTANT_URL: url,
    HOME_ASSISTANT_TOKEN_FILE: tokenPath,
    ASSISTANT_CLIENT_KEY_FILE: keyPath,
    HOME_ASSISTANT_APPROVED_LIGHTS: lights,
    ASSISTANT_WRITER_KEY_FILE: writerPath,
    HOME_ASSISTANT_WRITABLE_LIGHTS: writable,
    HOME_ASSISTANT_LIGHTING_SCENES: scenes,
  } = env;
  const writing = [writerPath, writable, scenes].some(
    (value) => value !== undefined,
  );
  if (
    !writing &&
    [url, tokenPath, keyPath, lights].every((value) => value === undefined)
  )
    return undefined;
  if (
    !url ||
    !tokenPath ||
    !keyPath ||
    !lights ||
    !isAbsolute(tokenPath) ||
    !isAbsolute(keyPath)
  )
    throw new SettingsError(
      'Set Home Assistant origin, absolute credential paths and approved lights together',
    );
  if (env.API_BIND_HOST !== undefined && env.API_BIND_HOST !== '127.0.0.1')
    throw new SettingsError('Home access requires loopback binding');
  let origin: URL;
  try {
    origin = new URL(url);
  } catch {
    throw new SettingsError('Invalid HOME_ASSISTANT_URL');
  }
  if (
    ![origin.origin, origin.origin + '/'].includes(url) ||
    !(
      origin.protocol === 'https:' ||
      (origin.protocol === 'http:' &&
        ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname))
    )
  )
    throw new SettingsError(
      'Use an HTTPS origin or loopback HTTP for Home Assistant',
    );
  const approved = lights.split(',').map((value) => value.trim());
  if (
    approved.length > 128 ||
    approved.some((id) => !lightId.test(id)) ||
    new Set(approved).size !== approved.length
  )
    throw new SettingsError('Invalid HOME_ASSISTANT_APPROVED_LIGHTS');
  const token = readLocal(tokenPath, 8192).trim();
  const client = readLocal(keyPath, 128).trim();
  if (
    !/^[A-Za-z0-9._~-]{20,8192}$/.test(token) ||
    !/^[0-9a-f]{64}$/.test(client) ||
    token === client
  )
    throw new SettingsError('Invalid or reused Home Assistant credentials');
  let writer;
  if (writing) {
    if (!writerPath || !isAbsolute(writerPath) || !writable)
      throw new SettingsError(
        'Set a writer key file and writable lights together',
      );
    const key = readLocal(writerPath, 128).trim();
    if (!/^[0-9a-f]{64}$/.test(key) || key === token || key === client)
      throw new SettingsError('Invalid or reused writer key');
    const ids = targets(writable, lightId);
    if ([...ids].some((id) => !approved.includes(id)))
      throw new SettingsError('Writable lights must be approved for reads');
    writer = {
      key,
      lights: ids,
      scenes:
        scenes === undefined ? new Set<string>() : targets(scenes, sceneId),
    };
  }
  if (env.ASSISTANT_OPERATOR_KEY_FILE) {
    const operator = operatorKey(env.ASSISTANT_OPERATOR_KEY_FILE);
    if (operator === client || operator === token || operator === writer?.key)
      throw new SettingsError(
        'Use separate operator and Home Assistant credentials',
      );
  }
  return {
    origin: origin.origin,
    token,
    client,
    approved: new Set(approved),
    writer,
  };
}
export type HomeConfig = NonNullable<ReturnType<typeof homeConfig>>;
export const HOME_CONFIG = Symbol('HOME_CONFIG');
