import type { Phrase, PhraseId } from '@home-assist/contracts';
import { closeSync, openSync, readSync, fstatSync, constants } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { resolve, isAbsolute } from 'node:path';
import { ollamaConfig } from '../inference/ollama.config';
import { speechConfig } from '../speech/speech';

import { limits, lightingLimits, type LightingVerification } from './limits';
const sections = ['inference', 'speech'] as const;
type Section = (typeof sections)[number];
type Timeouts = Readonly<Record<Section, number>>;
const fields = Object.keys(lightingLimits) as (keyof LightingVerification)[];
type Candidate = {
  assistant: AssistantProfile;
  phrases: readonly Phrase[];
  timeouts: Timeouts;
  lighting: LightingVerification;
};
export type AssistantProfile = Readonly<{
  name: string;
  tone: 'warm' | 'concise' | 'formal';
}>;
export const defaultProfile: AssistantProfile = Object.freeze({
  name: 'Jarvis',
  tone: 'warm',
});

function profile(value: unknown): AssistantProfile {
  if (
    !object(value) ||
    Object.keys(value).some((key) => key !== 'name' && key !== 'tone')
  )
    throw new SettingsError('Invalid assistant profile');
  const { name = defaultProfile.name, tone = defaultProfile.tone } = value;
  if (
    typeof name !== 'string' ||
    !/^\p{L}[\p{L}\p{M} -]{0,31}$/u.test(name) ||
    name.trim() !== name ||
    (tone !== 'warm' && tone !== 'concise' && tone !== 'formal')
  )
    throw new SettingsError('Invalid assistant name or tone');
  return Object.freeze({ name, tone });
}
function checked(field: keyof LightingVerification, value: unknown) {
  const { min, max } = lightingLimits[field];
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    throw new SettingsError(
      'lighting.' + field + ' must be an integer from ' + min + ' to ' + max,
    );
  return value;
}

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

export const phraseIds = [
  'lights.list',
  'lights.state',
  'lights.brightness.get',
  'lights.on',
  'lights.off',
  'lights.brightness.set',
] as const satisfies readonly PhraseId[];
function parsePhrases(input: unknown): readonly Phrase[] {
  if (
    !object(input) ||
    Object.keys(input).some((k) => !phraseIds.some((id) => id === k))
  )
    throw new SettingsError('Invalid intent name');
  const phrases: Phrase[] = [];
  const seen = new Set<string>();
  for (const id of phraseIds) {
    const section = input[id];
    if (section === undefined) continue;
    if (
      !object(section) ||
      Object.keys(section).length !== 1 ||
      !Array.isArray(section.aliases) ||
      section.aliases.length > 16
    )
      throw new SettingsError('Invalid aliases for ' + id);
    for (const raw of section.aliases) {
      if (typeof raw !== 'string' || raw.length > 120 || /\p{Cc}/u.test(raw))
        throw new SettingsError('Invalid phrase for ' + id);
      const template = raw
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[?.!]+$/, '')
        .trim()
        .replace(/^please,? /, '')
        .replace(/,? please$/, '')
        .replace(/^what['\u2019]s /, 'what is ');
      const slots = template.match(/\{[^{}]*\}/g) ?? [];
      const required =
        id === 'lights.list'
          ? ''
          : id === 'lights.brightness.set'
            ? '{entity},{percent}'
            : '{entity}';
      if (
        slots.join(',') !== required ||
        !/^\p{L}/u.test(template) ||
        !template
          .split(' ')
          .every(
            (word) =>
              /^[\p{L}\p{N}'-]+$/u.test(word) ||
              word === '{entity}' ||
              word === '{percent}',
          ) ||
        (id === 'lights.brightness.set' &&
          !/\{entity\} .+ \{percent\}$/.test(template))
      )
        throw new SettingsError('Invalid phrase template for ' + id);
      if (seen.has(template)) throw new SettingsError('Duplicate intent alias');
      seen.add(template);
      phrases.push(Object.freeze({ id, template }));
    }
  }
  return Object.freeze(phrases);
}

export function parseSettings(raw: string): Partial<Timeouts> & {
  assistant?: AssistantProfile;
  phrases?: readonly Phrase[];
  lighting?: Partial<LightingVerification>;
} {
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch {
    throw new SettingsError('Invalid JSON');
  }
  if (!object(doc) || doc.schemaVersion !== 1)
    throw new SettingsError('Expected schemaVersion 1');
  if (
    Object.keys(doc).some(
      (k) =>
        ![
          'schemaVersion',
          'assistant',
          'intents',
          'lighting',
          ...sections,
        ].includes(k),
    )
  )
    throw new SettingsError('Unknown or restart-only setting');
  const result: Partial<Record<Section, number>> & {
    assistant?: AssistantProfile;
    phrases?: readonly Phrase[];
  } = {};
  if (doc.assistant !== undefined) result.assistant = profile(doc.assistant);
  if (doc.intents !== undefined) result.phrases = parsePhrases(doc.intents);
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
  if (doc.lighting === undefined) return result;
  const lighting = doc.lighting;
  if (
    !object(lighting) ||
    Object.keys(lighting).some((k) => !Object.keys(lightingLimits).includes(k))
  )
    throw new SettingsError('Invalid lighting fields');
  for (const field of fields)
    if (lighting[field] !== undefined) checked(field, lighting[field]);
  return { ...result, lighting };
}

export class Settings {
  readonly file?: string;
  readonly port: number;
  readonly host: string;
  readonly selectReads: boolean;
  readonly inference: ReturnType<typeof ollamaConfig>;
  readonly speech: ReturnType<typeof speechConfig>;
  private readonly base: Timeouts;
  private readonly overrides: readonly Section[];
  private active: Candidate;
  private readonly lightingBase: LightingVerification;
  private readonly lightingOverrides: readonly (keyof LightingVerification)[];
  private revision: string = randomUUID();
  private outcome = 'startup';
  constructor(env: NodeJS.ProcessEnv) {
    const port = env.PORT ?? '3000';
    if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
      throw new SettingsError('Invalid PORT');
    this.port = Number(port);
    this.host = env.API_BIND_HOST ?? '127.0.0.1';
    if (!['127.0.0.1', '0.0.0.0', 'assistant-ingress'].includes(this.host))
      throw new SettingsError('Invalid API_BIND_HOST');
    const selection = env.ASSISTANT_MCP_SELECTION ?? 'false';
    if (
      !['true', 'false'].includes(selection) ||
      (selection === 'true' &&
        (env.ASSISTANT_SATELLITE_MCP !== 'true' ||
          this.host !== 'assistant-ingress'))
    )
      throw new SettingsError(
        'Read selection requires the integrated MCP deployment',
      );
    this.selectReads = selection === 'true';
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
    this.lightingOverrides = fields.filter(
      (field) => env[lightingLimits[field].key] !== undefined,
    );
    const value = (field: keyof LightingVerification) => {
      const limit = lightingLimits[field];
      const input = env[limit.key];
      if (input === undefined) return limit.fallback;
      return checked(field, /^(0|[1-9]\d*)$/.test(input) ? Number(input) : NaN);
    };
    this.lightingBase = {
      verificationTimeoutMs: value('verificationTimeoutMs'),
      pollIntervalMs: value('pollIntervalMs'),
      brightnessTolerance: value('brightnessTolerance'),
    };
    this.active = this.candidate().values;
  }
  get timeouts() {
    return this.active.timeouts;
  }
  get phrases() {
    return this.active.phrases;
  }
  get assistant() {
    return this.active.assistant;
  }
  get lighting() {
    return this.active.lighting;
  }
  private candidate() {
    const raw = this.file ? readLocal(this.file, 65536) : '';
    const {
      phrases = Object.freeze([]),
      assistant = defaultProfile,
      lighting: light,
      ...file
    } = this.file ? parseSettings(raw) : {};
    const values = { ...this.base, ...file };
    const masked = this.overrides.filter((k) => file[k] !== undefined);
    for (const k of masked) values[k] = this.base[k];
    const lighting = { ...this.lightingBase, ...light };
    const lightMasked = this.lightingOverrides.filter(
      (k) => light?.[k] !== undefined,
    );
    for (const key of lightMasked) lighting[key] = this.lightingBase[key];
    if (lighting.pollIntervalMs > lighting.verificationTimeoutMs)
      throw new SettingsError(
        'Lighting poll interval exceeds verification timeout',
      );
    return {
      values: {
        assistant,
        phrases,
        timeouts: Object.freeze(values),
        lighting: Object.freeze(lighting),
      },
      masked: [...masked, ...lightMasked.map((k) => 'lighting.' + k)],
      digest: createHash('sha256').update(raw).digest('hex'),
    };
  }
  private changes(next: Candidate) {
    return [
      ...(next.assistant.name !== this.active.assistant.name ||
      next.assistant.tone !== this.active.assistant.tone
        ? ['assistant']
        : []),
      ...(JSON.stringify(next.phrases) !== JSON.stringify(this.active.phrases)
        ? ['intents']
        : []),
      ...sections.filter((k) => next.timeouts[k] !== this.active.timeouts[k]),
      ...fields
        .filter((k) => next.lighting[k] !== this.active.lighting[k])
        .map((k) => 'lighting.' + k),
    ];
  }
  status() {
    return { revision: this.revision, outcome: this.outcome };
  }
  plan() {
    const { values, masked, digest } = this.candidate();
    const changed = this.changes(values);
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
      const changed = this.changes(next.values);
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
