import type { Scope } from '../clients/registry';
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
  writer?: boolean;
  browser?: boolean;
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
const readiness = choice(
  'ready',
  'cold',
  'warming',
  'unknown',
  'unavailable',
  'disabled',
);
const inference = choice('ready', 'disabled', 'unavailable');
const lightList = {
  type: 'array',
  items: object(
    {
      name: { ...string, minLength: 1, maxLength: 255 },
      state: choice('on', 'off'),
      percent: { type: 'integer', minimum: 0, maximum: 100 },
    },
    ['name', 'state'],
  ),
};
const observation = object(
  {
    state: choice('on', 'off'),
    brightness: { type: 'integer', minimum: 0, maximum: 255 },
  },
  ['state'],
);
const lightSchema = object({
  entityId: string,
  state: choice('on', 'off', 'unknown', 'unavailable'),
  brightness: { type: 'integer', minimum: 0, maximum: 255, nullable: true },
  area: { ...string, nullable: true },
});
export const operations = {
  browserSession: {
    tag: 'Clients',
    summary: 'Check a paired local browser session',
    description:
      'Validates the same-origin browser cookie without returning credentials.',
    browser: true,
    output: json(
      object({ status: choice('paired'), speech: { type: 'boolean' } }),
    ),
    errors: [401, 403],
  },
  browserPhrases: {
    tag: 'Satellite',
    summary: 'Get configured lighting phrases',
    description:
      'Paired local browser with lighting access. Only custom templates and the active revision are returned.',
    browser: true,
    output: json(
      object({
        phrases: {
          type: 'array',
          maxItems: 96,
          items: object({ id: string, template: string }),
        },
        revision: string,
      }),
    ),
    errors: [401, 403, 503],
  },
  browserLights: {
    tag: 'Satellite',
    summary: 'List, inspect or operate the approved light',
    description:
      'Paired local browser only. Power and brightness require a separate browser write grant and the host writer allowlist. Verified means Home Assistant reported the requested state.',
    browser: true,
    input: json(
      object({
        sessionId: { ...string, format: 'uuid' },
        message: { ...string, minLength: 1, maxLength: 4096 },
      }),
    ),
    output: json(
      object(
        {
          kind: choice(
            'lights.list',
            'lights.state',
            'action',
            'clarify',
            'unavailable',
            'reset',
          ),
          text: string,
          lights: lightList,
          observed: observation,
          outcome: choice('verified', 'executed', 'unknown', 'not_executed'),
        },
        ['kind', 'text'],
      ),
    ),
    errors: [400, 401, 403, 429, 503, 504],
  },
  satelliteTurn: {
    tag: 'Satellite',
    summary: 'Submit one typed or transcribed turn',
    description:
      'Workstation identity required. Chat and household operations require separate permissions. Use a fresh UUID per conversation. Reset clears chat history and the last light reference.',
    input: json({
      oneOf: [
        object({
          sessionId: { ...string, format: 'uuid' },
          message: { ...string, minLength: 1, maxLength: 4096 },
        }),
        object({
          sessionId: { ...string, format: 'uuid' },
          reset: { type: 'boolean', enum: [true] },
        }),
      ],
    }),
    output: json(
      object(
        {
          kind: choice(
            'chat',
            'lights.list',
            'lights.state',
            'clarify',
            'action',
            'reset',
            'unavailable',
          ),
          text: string,
          lights: lightList,
          observed: observation,
          outcome: choice('verified', 'executed', 'unknown', 'not_executed'),
        },
        ['kind', 'text'],
      ),
    ),
    errors: [400, 404, 429, 502, 504],
  },
  pairBrowser: {
    tag: 'Clients',
    summary: 'Pair a local browser',
    description:
      'Exchange a single-use code within five minutes from the same loopback origin. Sets an HttpOnly session cookie for eight hours.',
    input: json(
      object(
        {
          code: { type: 'string', pattern: '^[a-f0-9]{32}$' },
          speech: { type: 'boolean', default: false },
        },
        ['code'],
      ),
    ),
    output: status('paired'),
    errors: [401, 403],
  },
  logoutBrowser: {
    tag: 'Clients',
    summary: 'Sign out of this browser',
    description:
      'Same-origin loopback only. Invalidates and clears the session cookie.',
    output: status('signed_out'),
    errors: [403],
  },
  clientIdentity: {
    tag: 'Clients',
    summary: 'Inspect the authenticated satellite identity',
    description:
      'Requires the identity scope. Scope names describe the client grant. Household and operator keys are rejected.',
    output: json(
      object({ id: string, scopes: { type: 'array', items: string } }),
    ),
    errors: [401, 403, 503],
  },
  action: {
    tag: 'Agent',
    summary: 'Request one approved lighting action',
    writer: true,
    description:
      'Disabled by default. May operate a physical device. Check outcome even on HTTP 200. Never automatically retry an unknown outcome. Scene verification checks activation only.',
    input: json({
      oneOf: [
        object({
          message: {
            ...string,
            minLength: 1,
            maxLength: 256,
            description:
              'turn on light.example, turn off light.example, set light.example brightness to 128 or activate scene.example',
          },
        }),
        object({
          tool: choice('lights.on', 'lights.off'),
          arguments: object({
            entityId: { ...string, pattern: '^light\\.[a-z0-9_]{1,128}$' },
          }),
        }),
        object({
          tool: choice('lights.brightness'),
          arguments: object({
            entityId: { ...string, pattern: '^light\\.[a-z0-9_]{1,128}$' },
            brightness: { type: 'integer', minimum: 1, maximum: 255 },
          }),
        }),
        object({
          tool: choice('scenes.activate'),
          arguments: object({
            entityId: { ...string, pattern: '^scene\\.[a-z0-9_]{1,128}$' },
          }),
        }),
      ],
    }),
    output: json(
      object(
        {
          tool: choice(
            'lights.on',
            'lights.off',
            'lights.brightness',
            'scenes.activate',
          ),
          entityId: string,
          observed: observation,
          outcome: choice('not_executed', 'unknown', 'executed', 'verified'),
        },
        ['tool', 'entityId', 'outcome'],
      ),
    ),
    errors: [400, 401, 403, 413, 429],
  },
  agent: {
    tag: 'Agent',
    summary: 'Process one read-only turn',
    description:
      'Use list lights, list areas, state of light.example or where is light.example? Set mode to chat for model text without tools. Omit sessionId for stateless chat, pass new to start or a returned ID to continue. Send endSession alone to forget it.',
    reader: true,
    input: json(
      {
        oneOf: [
          object(
            {
              message: {
                ...string,
                minLength: 1,
                maxLength: 4096,
                pattern: '\\S',
              },
              mode: { ...choice('home'), default: 'home' },
            },
            ['message'],
          ),
          object(
            {
              message: {
                ...string,
                minLength: 1,
                maxLength: 4096,
                pattern: '\\S',
              },
              mode: choice('chat'),
              sessionId: {
                oneOf: [choice('new'), { ...string, format: 'uuid' }],
              },
            },
            ['message', 'mode'],
          ),
          object({ endSession: { ...string, format: 'uuid' } }),
          object({
            tool: choice('lights.list', 'areas.list'),
            arguments: { type: 'object', additionalProperties: false },
          }),
          object({
            tool: choice('lights.state', 'lights.area'),
            arguments: object({
              entityId: { ...string, pattern: '^light\\.[a-z0-9_]{1,128}$' },
            }),
          }),
        ],
      },
      { message: 'list lights' },
    ),
    output: json({
      oneOf: [
        object(
          {
            kind: choice('chat'),
            text: { ...string, maxLength: 16384 },
            sessionId: { ...string, format: 'uuid' },
          },
          ['kind', 'text'],
        ),
        object({ kind: choice('session.ended') }),
        object({
          kind: choice('areas.list'),
          areas: { type: 'array', items: string },
        }),
        object({
          kind: choice('lights.list'),
          entityIds: { type: 'array', items: string },
        }),
        object({ kind: choice('lights.state'), light: lightSchema }),
        object({
          kind: choice('lights.area'),
          entityId: string,
          area: { ...string, nullable: true },
        }),
      ],
    }),
    errors: [401, 403, 404, ...providerErrors],
  },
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
    output: json(
      object({
        inference,
        inferenceReadiness: readiness,
        recognition: speech,
        synthesis: speech,
      }),
    ),
  },
  inferenceHealth: {
    tag: 'Inference',
    summary: 'Model availability',
    description:
      'Status reports local model availability. Readiness reports residency or warm-up without triggering inference.',
    output: json(object({ status: inference, readiness })),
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
      'Browser sessions must opt in to speech at pairing. Send raw WAV bytes with a canonical 44-byte header, mono 16 kHz signed 16-bit little-endian PCM, up to 30 seconds (' +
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
      'Browser sessions must opt in to speech at pairing. Send nonblank text to receive a mono 16-bit PCM WAV at the configured voice rate.',
    input: json(
      object({
        text: { ...string, minLength: 1, maxLength: 500, pattern: '\\S' },
      }),
      { text: 'Hello' },
    ),
    output: wave,
    errors: [...providerErrors, 422],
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
    output: json(lightSchema, {
      entityId: 'light.example',
      state: 'on',
      brightness: 128,
      area: 'Example',
    }),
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
// Every operation must explicitly select a client scope or its own access policy.
export const clientScopes: Record<OperationId, Scope | null> = {
  browserSession: null,
  browserPhrases: null,
  browserLights: null,
  satelliteTurn: 'identity',
  pairBrowser: null,
  logoutBrowser: null,
  action: null,
  agent: null,
  homeHealth: null,
  light: null,
  index: null,
  live: null,
  openapi: null,
  docs: null,
  clientIdentity: 'identity',
  chat: 'chat',
  dependencies: 'diagnostics',
  inferenceHealth: 'diagnostics',
  transcribe: 'speech.recognition',
  synthesize: 'speech.synthesis',
};
export const operationKey = Symbol('api.operation');
export const ApiOperation = (id: OperationId) => SetMetadata(operationKey, id);

const failures: Record<number, string> = {
  400: 'Invalid request',
  401: 'Authentication required or operation disabled',
  403: 'Entity or operation not approved',
  404: 'Session not found or expired',
  413: 'Payload too large',
  422: 'No speech detected or configured language mismatch',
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
    browser: {
      type: 'apiKey',
      in: 'cookie',
      name: 'assistant_session',
      description:
        'Paired loopback browser session. Speech requires opt-in at pairing.',
    },
    satellite: {
      type: 'http',
      scheme: 'bearer',
      description: 'Local satellite key only. Keep it outside browser clients.',
    },
    writer: {
      type: 'http',
      scheme: 'bearer',
      description:
        'Separate local lighting writer key. Never supply a reader, operator or Home Assistant credential.',
    },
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
  const scope = clientScopes[id];
  return {
    operationId: id,
    tags: [spec.tag],
    summary: spec.summary,
    description: spec.description,
    ...(scope
      ? {
          security: [
            { satellite: [] },
            ...(scope === 'chat' ||
            scope === 'diagnostics' ||
            scope === 'speech.recognition' ||
            scope === 'speech.synthesis'
              ? [{ browser: [] }]
              : []),
          ],
        }
      : {}),
    ...(spec.reader ? { security: [{ reader: [] }] } : {}),
    ...(spec.writer ? { security: [{ writer: [] }] } : {}),
    ...(spec.browser ? { security: [{ browser: [] }] } : {}),
    ...(spec.parameters ? { parameters: spec.parameters } : {}),
    ...(spec.input
      ? { requestBody: { required: true, content: spec.input } }
      : {}),
    responses: {
      200: { description: 'Success', headers, content: spec.output },
      ...Object.fromEntries(
        [...(spec.errors ?? []), ...(scope ? [401, 403, 503] : []), 500].map(
          (code) => [code, { $ref: '#/components/responses/Error' + code }],
        ),
      ),
    },
  };
}
