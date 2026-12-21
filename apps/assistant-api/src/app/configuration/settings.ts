import { closeSync, openSync, readSync, fstatSync, constants } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { resolve, isAbsolute } from 'node:path';
import { ollamaConfig } from '../inference/ollama.config';
import { speechConfig } from '../speech/speech';

import { limits } from './limits';
const sections = ['inference', 'speech'] as const;
type Section = (typeof sections)[number];
type Timeouts = Readonly<Record<Section, number>>;

export class SettingsError extends Error {}

export function readLocal(path: string, limit: number) {
  try {
    const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile()) throw new Error();
      const buf = Buffer.alloc(limit + 1);
      let length = 0;
      while (length <= limit) {
        const count = readSync(fd, buf, length, buf.length - length, null);
        if (!count)
          return new TextDecoder('utf-8', { fatal: true }).decode(
            buf.subarray(0, length),
          );
        length += count;
      }
    } finally {
      closeSync(fd);
    }
  } catch {
    throw new SettingsError('Cannot read a regular UTF-8 configuration file');
  }
  throw new SettingsError('Configuration file exceeds size limit');
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseSettings(raw: string): Partial<Timeouts> {
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    throw new SettingsError('Invalid JSON');
  }
  if (!object(doc) || doc.schemaVersion !== 1)
    throw new SettingsError('Expected schemaVersion 1');
  if (Object.keys(doc).some((k) => !['schemaVersion', ...sections].includes(k)))
    throw new SettingsError('Unknown or restart-only setting');
  const result: Partial<Record<Section, number>> = {};
  for (const section of sections) {
    const item = doc[section];
    if (item === undefined) continue;
    if (!object(item) || Object.keys(item).some((k) => k !== 'timeoutMs'))
      throw new SettingsError('Invalid fields in ' + section);
    const value = item.timeoutMs;
    if (value === undefined) continue;
    const max = limits[section].max;
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < 1 ||
      value > max
    )
      throw new SettingsError(
        section + '.timeoutMs must be an integer from 1 to ' + max,
      );
    result[section] = value;
  }
  return result;
}

export class Settings {
  readonly file?: string;
  readonly port: number;
  readonly host: string;
  readonly inference: ReturnType<typeof ollamaConfig>;
  readonly speech: ReturnType<typeof speechConfig>;
  private readonly base: Timeouts;
  private readonly overrides: readonly Section[];
  private active: Timeouts;
  private revision: string = randomUUID();
  private outcome = 'startup';
  constructor(env: NodeJS.ProcessEnv) {
    const port = env.PORT ?? '3000';
    if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
      throw new SettingsError('Invalid PORT');
    this.port = Number(port);
    this.host = env.API_BIND_HOST ?? '127.0.0.1';
    if (!['127.0.0.1', '0.0.0.0'].includes(this.host))
      throw new SettingsError('Invalid API_BIND_HOST');
    if (env.ASSISTANT_CONFIG_FILE !== undefined) {
      if (!isAbsolute(env.ASSISTANT_CONFIG_FILE))
        throw new SettingsError('ASSISTANT_CONFIG_FILE must be absolute');
      this.file = resolve(env.ASSISTANT_CONFIG_FILE);
    }
    this.inference = Object.freeze(ollamaConfig(env));
    this.speech = Object.freeze(speechConfig(env));
    this.base = {
      inference: this.inference.timeoutMs,
      speech: this.speech.timeoutMs,
    };
    this.overrides = sections.filter((k) => env[limits[k].key] !== undefined);
    this.active = this.candidate().values;
  }
  get timeouts() {
    return this.active;
  }
  private candidate() {
    const raw = this.file ? readLocal(this.file, 65536) : '';
    const file = this.file ? parseSettings(raw) : {};
    const values = { ...this.base, ...file };
    const masked = this.overrides.filter((k) => file[k] !== undefined);
    for (const k of masked) values[k] = this.base[k];
    return {
      values: Object.freeze(values),
      masked,
      digest: createHash('sha256').update(raw).digest('hex'),
    };
  }
  status() {
    return { revision: this.revision, outcome: this.outcome };
  }
  plan() {
    const { values, masked, digest } = this.candidate();
    const changed = sections.filter((k) => values[k] !== this.active[k]);
    return {
      revision: this.revision,
      digest,
      changed,
      environmentOverrides: masked,
    };
  }
  reload(revision: string, digest: string) {
    // Synchronous bounded read and swap. No other reload can interleave.
    try {
      const next = this.candidate();
      if (revision !== this.revision || digest !== next.digest)
        throw new SettingsError('Stale plan. Plan again.');
      const changed = sections.filter((k) => next.values[k] !== this.active[k]);
      if (changed.length) {
        this.active = next.values;
        this.revision = randomUUID();
      }
      this.outcome = changed.length ? 'applied' : 'unchanged';
      return { ...this.status(), changed };
    } catch (error) {
      this.outcome = 'rejected';
      throw error;
    }
  }
}
