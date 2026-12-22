import { isDeepStrictEqual } from 'node:util';
import { parseDocument } from 'yaml';
import { record, invalid } from '../home/home';
import { lightId } from '../home/home.config';
import type { ReviewedRead } from './http.mts';

const name = 'homeassistant__GetLiveContext';
const text = { type: 'string' };
const schema = {
  type: 'object',
  properties: {
    name: text,
    area: text,
    domain: { anyOf: [text, { type: 'array', items: text }] },
  },
};

// Core adds documentation to the three input properties. No other schema
// differences are accepted, including new defaults or required parameters.
function matches(input: unknown) {
  if (!record(input) || !record(input.properties)) return false;
  const copy = structuredClone(input);
  if (!record(copy.properties)) return false;
  for (const property of Object.values(copy.properties)) {
    if (!record(property)) return false;
    delete property.description;
  }
  return isDeepStrictEqual(copy, schema);
}

export function contextState(raw: string, expectedName: string) {
  if (raw.length > 8192 || !expectedName.trim()) return invalid();
  const envelope: unknown = JSON.parse(raw);
  if (
    !record(envelope) ||
    Object.keys(envelope).length !== 1 ||
    typeof envelope.result !== 'string'
  )
    return invalid();
  const prefix =
    'Live Context: An overview of the areas and the devices in this smart home:\n';
  if (!envelope.result.startsWith(prefix)) return invalid();
  const doc = parseDocument(envelope.result.slice(prefix.length), {
    schema: 'core',
    logLevel: 'silent',
  });
  if (doc.errors.length || doc.warnings.length) return invalid();
  const rows: unknown = doc.toJS({ maxAliasCount: 0 });
  if (!Array.isArray(rows) || rows.length !== 1) return invalid();
  const light: unknown = rows[0];
  if (
    !record(light) ||
    light.domain !== 'light' ||
    light.names !== expectedName ||
    (light.state !== 'on' && light.state !== 'off')
  )
    return invalid();
  return light.state;
}

export function haosRead(approved: string, expectedName: string): ReviewedRead {
  return async (client, entityId, signal) => {
    if (
      !lightId.test(approved) ||
      entityId !== approved ||
      !expectedName.trim()
    )
      return invalid();
    const options = { signal, timeout: 5000 };
    const list = await client.listTools({}, options);
    const candidates = list.tools.filter((tool) => tool.name === name);
    const tool = candidates[0];
    if (
      list.nextCursor !== undefined ||
      list.tools.length > 64 ||
      candidates.length !== 1 ||
      tool.annotations?.readOnlyHint !== true ||
      tool.outputSchema !== undefined ||
      !matches(tool.inputSchema)
    )
      return invalid();
    signal.throwIfAborted();
    const reply = await client.callTool(
      { name, arguments: { name: approved, domain: 'light' } },
      options,
    );
    const part = reply.content[0];
    if (
      reply.isError ||
      reply.structuredContent !== undefined ||
      reply.content.length !== 1 ||
      part?.type !== 'text'
    )
      return invalid();
    return { entityId, state: contextState(part.text, expectedName) };
  };
}
