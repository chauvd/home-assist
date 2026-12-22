import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  unlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, beforeEach, afterEach } from 'vitest';
import {
  authenticate,
  keyName,
  registryName,
  provision,
  grantHousehold,
} from './registry';

let root: string, registry: string, credentials: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'client-test-'));
  registry = join(root, 'registry');
  credentials = join(root, 'keys');
  mkdirSync(registry);
  mkdirSync(credentials);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
const raw = () => readFileSync(join(registry, registryName), 'utf8');
const key = () => readFileSync(join(credentials, keyName), 'utf8');
const run = (action: 'ensure' | 'rotate' | 'revoke' = 'ensure') =>
  provision(registry, credentials, action);

it('persists opt-in grants without restoring them after rotation', () => {
  run();
  grantHousehold(registry, 'read');
  expect(run()).toBe('unchanged');
  expect(authenticate(raw(), key())?.scopes).toContain('home.read');
  expect(authenticate(raw(), key())?.scopes).not.toContain('home.write');
  grantHousehold(registry, 'write');
  run('revoke');
  expect(() => grantHousehold(registry, 'read')).toThrow();
  run('rotate');
  expect(authenticate(raw(), key())?.scopes).not.toContain('home.read');
  expect(authenticate(raw(), key())?.scopes).not.toContain('home.write');
});

it('preserves credentials across startup without storing the bearer key in the registry', () => {
  expect(run()).toBe('created');
  const initial = key();
  expect(raw().includes(initial)).toBe(false);
  expect(run()).toBe('unchanged');
  expect(key() === initial).toBe(true);
  expect(authenticate(raw(), initial)?.id).toBe('workstation');
  expect(run('rotate')).toBe('rotated');
  expect(authenticate(raw(), initial)).toBeNull();
  expect(authenticate(raw(), key())).toBeTruthy();
  expect(run('revoke')).toBe('revoked');
  expect(run()).toBe('revoked');
  expect(authenticate(raw(), key())).toBeNull();
});
it('rejects missing or mismatched keys until explicit rotation', () => {
  run();
  unlinkSync(join(credentials, keyName));
  expect(() => run()).toThrow();
  run('rotate');
  writeFileSync(join(credentials, keyName), 'invalid');
  expect(() => run()).toThrow();
  unlinkSync(join(registry, registryName));
  expect(() => run()).toThrow();
});
it('rejects overlapping provisioning and invalid grants', () => {
  run();
  const record = JSON.parse(raw());
  writeFileSync(
    join(registry, registryName),
    JSON.stringify({ ...record, scopes: ['writer'] }),
  );
  expect(() => run()).toThrow();
  mkdirSync(join(registry, '.provisioning'));
  expect(() => run('rotate')).toThrow();
});
