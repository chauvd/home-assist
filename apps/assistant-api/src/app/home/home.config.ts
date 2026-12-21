import { isAbsolute } from 'node:path';
import { readLocal, SettingsError } from '../configuration/settings';
import { operatorKey } from '../configuration/management';

export const lightId = /^light\.[a-z0-9_]{1,128}$/;
export function homeConfig(env: NodeJS.ProcessEnv) {
  const {
    HOME_ASSISTANT_URL: url,
    HOME_ASSISTANT_TOKEN_FILE: tokenPath,
    ASSISTANT_CLIENT_KEY_FILE: keyPath,
    HOME_ASSISTANT_APPROVED_LIGHTS: lights,
  } = env;
  if ([url, tokenPath, keyPath, lights].every((value) => value === undefined))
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
  if (env.ASSISTANT_OPERATOR_KEY_FILE) {
    const operator = operatorKey(env.ASSISTANT_OPERATOR_KEY_FILE);
    if (operator === client || operator === token)
      throw new SettingsError(
        'Use separate operator and Home Assistant credentials',
      );
  }
  return { origin: origin.origin, token, client, approved: new Set(approved) };
}
export type HomeConfig = NonNullable<ReturnType<typeof homeConfig>>;
export const HOME_CONFIG = Symbol('HOME_CONFIG');
