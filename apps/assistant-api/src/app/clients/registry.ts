import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const clientId = 'workstation';
export const registryName = 'workstation.json';
export const keyName = 'workstation.key';
export const scopes = [
  'identity',
  'diagnostics',
  'chat',
  'speech.recognition',
  'speech.synthesis',
] as const;
const availableScopes = [...scopes, 'home.read', 'home.write'] as const;
export type Scope = (typeof availableScopes)[number];

function digest(key: string) {
  return createHash('sha256').update(key).digest();
}

function parse(raw: string) {
  const record: unknown = JSON.parse(raw);
  if (
    !record ||
    typeof record !== 'object' ||
    !('version' in record) ||
    record.version !== 1 ||
    !('id' in record) ||
    record.id !== clientId ||
    !('revoked' in record) ||
    typeof record.revoked !== 'boolean' ||
    !('hash' in record) ||
    typeof record.hash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(record.hash) ||
    !('scopes' in record) ||
    !Array.isArray(record.scopes) ||
    !record.scopes.every((s: unknown): s is Scope =>
      availableScopes.some((allowed) => allowed === s),
    )
  )
    throw Error('Invalid client registry');
  return {
    version: 1,
    id: clientId,
    hash: record.hash,
    revoked: record.revoked,
    scopes: record.scopes,
  };
}

export function authenticate(raw: string, key: string) {
  const client = parse(raw);
  if (
    client.revoked ||
    !/^sat_[a-f0-9]{64}$/.test(key) ||
    !timingSafeEqual(digest(key), Buffer.from(client.hash, 'hex'))
  )
    return null;
  return { id: client.id, scopes: client.scopes };
}

function optionalFile(path: string) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return undefined;
    throw error;
  }
}

function replace(path: string, value: string) {
  const tmp = path + '.' + randomBytes(12).toString('hex') + '.tmp';
  writeFileSync(tmp, value, { flag: 'wx', mode: 0o600, flush: true });
  renameSync(tmp, path);
}

// Offline operator command. Never expose grant changes through a conversational tool.
export function grantHousehold(
  registry: string,
  level: 'chat' | 'read' | 'write',
) {
  const file = join(registry, registryName);
  const lock = join(registry, '.provisioning');
  mkdirSync(lock, { mode: 0o700 });
  try {
    const client = parse(readFileSync(file, 'utf8'));
    if (client.revoked) throw Error('Revoked workstation');
    const grants: Scope[] = client.scopes.filter(
      (s) => s !== 'home.read' && s !== 'home.write',
    );
    if (level === 'read' || level === 'write') grants.push('home.read');
    if (level === 'write') grants.push('home.write');
    replace(
      file,
      JSON.stringify({
        ...client,
        scopes: grants,
        revision: randomBytes(16).toString('hex'),
      }),
    );
  } finally {
    rmdirSync(lock);
  }
}

export function provision(
  registry: string,
  credentials: string,
  action: 'ensure' | 'rotate' | 'revoke',
) {
  const lock = join(registry, '.provisioning');
  const file = join(registry, registryName);
  const secret = join(credentials, keyName);
  mkdirSync(lock, { mode: 0o700 });
  try {
    const raw = optionalFile(file);
    const previous = raw === undefined ? undefined : parse(raw);
    if (action === 'revoke') {
      if (!previous) throw Error('Unknown client');
      replace(file, JSON.stringify({ ...previous, revoked: true }));
      return 'revoked';
    }
    if (action === 'ensure') {
      if (previous?.revoked) return 'revoked';
      const key = optionalFile(secret);
      if (raw !== undefined || key !== undefined) {
        if (!raw || !key || !authenticate(raw, key))
          throw Error('Inconsistent client state');
        return 'unchanged';
      }
    } else if (!previous) throw Error('Unknown client');
    const key = 'sat_' + randomBytes(32).toString('hex');
    const record = {
      version: 1,
      id: clientId,
      hash: digest(key).toString('hex'),
      revoked: false,
      // Rotation cannot restore a revoked household grant.
      scopes:
        previous?.scopes.filter(
          (s) => s !== 'home.read' && s !== 'home.write',
        ) ?? scopes,
    };
    // Publish the verifier last. Interrupted updates require explicit recovery.
    replace(secret, key);
    replace(file, JSON.stringify(record));
    return previous ? 'rotated' : 'created';
  } finally {
    rmdirSync(lock);
  }
}
