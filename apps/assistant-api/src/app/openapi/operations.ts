import { SetMetadata } from '@nestjs/common';
import { maxWaveBytes } from '../speech/wave';

type Schema = Record<string, unknown>;
type Content = Record<string, { schema: Schema; example?: unknown }>;
interface Description {
  tag: string;
  summary: string;
  description: string;
  input?: Content;
  output: Content;
  errors?: number[];
  reader?: boolean;
  parameters?: object[];
}
const string = { type: 'string' };
const choice = (...values: string[]) => ({ ...string, enum: values });
const object = (
  properties: Record<string, Schema>,
  required = Object.keys(properties),
) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const json = (schema: Schema, example?: unknown) => ({
  'application/json': { schema, example },
});
const status = (...values: string[]) =>
  json(object({ status: choice(...values) }));
const wave = { 'audio/wav': { schema: { type: 'string', format: 'binary' } } };
const homeErrors = [401, 429, 503, 504];
const providerErrors = [400, 413, 429, 502, 503, 504];
const speech = choice('ready', 'busy', 'unavailable');
const inference = choice('ready', 'disabled', 'unavailable');
export const operations = {
  index: {
    tag: 'System',
    summary: 'API greeting',
    description: 'Check that the API root responds.',
    output: json(object({ message: string }), { message: 'Hello API' }),
  },
  live: {
    tag: 'System',
    summary: 'Application liveness',
    description: 'Checks the API without contacting providers.',
    output: status('ok'),
  },
  dependencies: {
    tag: 'System',
    summary: 'Dependency health',
    description:
      'Probe local inference and speech services without sending audio. An unavailable provider does not change liveness.',
    output: json(object({ inference, recognition: speech, synthesis: speech })),
  },
  inferenceHealth: {
    tag: 'Inference',
    summary: 'Model availability',
    description: 'Check whether local text inference is configured and ready.',
    output: status('ready', 'disabled', 'unavailable'),
  },
  chat: {
    tag: 'Inference',
    summary: 'Chat with the local model',
    description:
      'Send a nonblank message. Set stream to true for newline-delimited JSON. Each line is a delta with text, a terminal done event or a terminal error with an error code. Disconnecting cancels generation.',
    input: json(
      object(
        {
          message: { ...string, minLength: 1, maxLength: 4096, pattern: '\\S' },
          stream: { type: 'boolean', default: false },
        },
        ['message'],
      ),
      { message: 'Hello', stream: false },
    ),
    output: {
      ...json(object({ message: string }), { message: 'Hello!' }),
      'application/x-ndjson': {
        schema: { type: 'string', description: 'One ChatEvent per line.' },
        example: '{"type":"delta","text":"Hello!"}\n{"type":"done"}\n',
      },
    },
    errors: providerErrors,
  },
  transcribe: {
    tag: 'Speech',
    summary: 'Transcribe a recording',
    description:
      'Send raw WAV bytes with a canonical 44-byte header, mono 16 kHz signed 16-bit little-endian PCM, up to 30 seconds (' +
      maxWaveBytes +
      ' bytes).',
    input: wave,
    output: json(object({ text: string }), { text: 'Hello' }),
    errors: [...providerErrors, 422],
  },
  synthesize: {
    tag: 'Speech',
    summary: 'Synthesize speech',
    description:
      'Send nonblank text to receive a mono 16-bit PCM WAV at the configured voice rate.',
    input: json(
      object({
        text: { ...string, minLength: 1, maxLength: 500, pattern: '\\S' },
      }),
      { text: 'Hello' },
    ),
    output: wave,
    errors: providerErrors,
  },
  homeHealth: {
    tag: 'Home',
    summary: 'Check Home Assistant connectivity',
    description:
      'Verify authenticated REST access and a WebSocket heartbeat. Home access is optional and disabled by default.',
    reader: true,
    output: status('ready'),
    errors: homeErrors,
  },
  light: {
    tag: 'Home',
    summary: 'Read an approved light',
    description:
      'Read a single allowlisted light and resolve its area. Brightness and area can be null. This operation does not change device state.',
    reader: true,
    parameters: [
      {
        name: 'id',
        in: 'path',
        required: true,
        description: 'Explicitly approved light entity ID',
        schema: { ...string, pattern: '^light\\.[a-z0-9_]{1,128}$' },
        example: 'light.example',
      },
    ],
    output: json(
      object({
        entityId: string,
        state: choice('on', 'off', 'unknown', 'unavailable'),
        brightness: {
          type: 'integer',
          minimum: 0,
          maximum: 255,
          nullable: true,
        },
        area: { ...string, nullable: true },
      }),
      {
        entityId: 'light.example',
        state: 'on',
        brightness: 128,
        area: 'Example',
      },
    ),
    errors: [400, 403, ...homeErrors],
  },
  openapi: {
    tag: 'Discovery',
    summary: 'OpenAPI document',
    description: 'Import this JSON document into an OpenAPI client.',
    output: json({ type: 'object' }),
  },
  docs: {
    tag: 'Discovery',
    summary: 'API reference',
    description: 'Browse the local endpoint reference.',
    output: { 'text/html': { schema: string } },
  },
} satisfies Record<string, Description>;
export type OperationId = keyof typeof operations;
export const operationKey = Symbol('api.operation');
export const ApiOperation = (id: OperationId) => SetMetadata(operationKey, id);

const failures: Record<number, string> = {
  400: 'Invalid request',
  401: 'Reader authentication required or disabled',
  403: 'Light not approved',
  413: 'Payload too large',
  422: 'No speech detected',
  429: 'Provider busy',
  500: 'Internal error',
  502: 'Invalid provider response',
  503: 'Provider unavailable or cancelled',
  504: 'Provider timeout',
};
const headers = {
  'X-Request-Id': {
    description: 'Server-generated request identifier',
    schema: { type: 'string', format: 'uuid' },
  },
};
export const components = {
  securitySchemes: {
    reader: {
      type: 'http',
      scheme: 'bearer',
      description:
        'Local reader key only. Never supply a Home Assistant token or configuration operator key.',
    },
  },
  schemas: {
    ApiError: object({ error: string }),
    ChatEvent: {
      oneOf: [
        object({ type: choice('delta'), text: string }),
        object({ type: choice('done') }),
        object({ type: choice('error'), error: string }),
      ],
    },
  },
  responses: Object.fromEntries(
    Object.entries(failures).map(([code, description]) => [
      'Error' + code,
      {
        description,
        headers,
        content: json({ $ref: '#/components/schemas/ApiError' }),
      },
    ]),
  ),
};
export function operation(id: OperationId) {
  const spec: Description = operations[id];
  return {
    operationId: id,
    tags: [spec.tag],
    summary: spec.summary,
    description: spec.description,
    ...(spec.reader ? { security: [{ reader: [] }] } : {}),
    ...(spec.parameters ? { parameters: spec.parameters } : {}),
    ...(spec.input
      ? { requestBody: { required: true, content: spec.input } }
      : {}),
    responses: {
      200: { description: 'Success', headers, content: spec.output },
      ...Object.fromEntries(
        [...(spec.errors ?? []), 500].map((code) => [
          code,
          { $ref: '#/components/responses/Error' + code },
        ]),
      ),
    },
  };
}
