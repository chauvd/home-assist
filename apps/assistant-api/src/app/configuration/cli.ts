import { initialize } from './initialize';
import { resolve } from 'node:path';
import { managementPort, operatorKey } from './management';
import { defaultProfile, phraseIds, Settings, SettingsError } from './settings';
import { limits, lightingLimits } from './limits';

async function main() {
  const [action, arg, digest, ...rest] = process.argv.slice(2);
  if (action === 'init' && !arg) {
    const root = resolve(__dirname, '../../../../../config');
    initialize(root);
    console.log(
      'Created config/local. Restrict access to the API and trusted operators.',
    );
    return;
  }
  if (action === 'schema') {
    const section = (limit: (typeof limits)[keyof typeof limits]) => ({
      type: 'object',
      additionalProperties: false,
      properties: {
        timeoutMs: {
          type: 'integer',
          minimum: 1,
          maximum: limit.max,
          default: limit.fallback,
        },
      },
    });
    console.log(
      JSON.stringify(
        {
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          type: 'object',
          additionalProperties: false,
          required: ['schemaVersion'],
          properties: {
            schemaVersion: { const: 1 },
            assistant: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: {
                  type: 'string',
                  pattern: '^\\p{L}[\\p{L}\\p{M} -]{0,31}(?<! )$',
                  default: defaultProfile.name,
                },
                tone: {
                  enum: ['warm', 'concise', 'formal'],
                  default: defaultProfile.tone,
                },
              },
            },
            inference: section(limits.inference),
            speech: section(limits.speech),
            intents: {
              type: 'object',
              additionalProperties: false,
              properties: Object.fromEntries(
                phraseIds.map((id) => [
                  id,
                  {
                    type: 'object',
                    additionalProperties: false,
                    required: ['aliases'],
                    properties: {
                      aliases: {
                        type: 'array',
                        maxItems: 16,
                        uniqueItems: true,
                        items: { type: 'string', minLength: 1, maxLength: 120 },
                      },
                    },
                  },
                ]),
              ),
            },
            lighting: {
              type: 'object',
              additionalProperties: false,
              properties: Object.fromEntries(
                Object.entries(lightingLimits).map(([field, limit]) => [
                  field,
                  {
                    type: 'integer',
                    minimum: limit.min,
                    maximum: limit.max,
                    default: limit.fallback,
                  },
                ]),
              ),
            },
          },
        },
        null,
        2,
      ),
    );
    return;
  }
  if (action === 'validate' && arg && !digest) {
    const settings = new Settings({
      ...process.env,
      ASSISTANT_CONFIG_FILE: resolve(arg),
    });
    console.log(
      JSON.stringify({
        valid: true,
        environmentOverrides: settings.plan().environmentOverrides,
      }),
    );
    return;
  }
  if (
    rest.length ||
    !(
      (['status', 'plan'].includes(action) && !arg) ||
      (action === 'reload' &&
        arg &&
        /^[a-f0-9-]{36}$/.test(arg) &&
        digest &&
        /^[a-f0-9]{64}$/.test(digest))
    )
  )
    throw new SettingsError(
      'Use init, validate <file>, schema, status, plan or reload <revision> <digest>',
    );
  const key = operatorKey(process.env.ASSISTANT_OPERATOR_KEY_FILE ?? '');
  const response = await fetch(
    'http://127.0.0.1:' + managementPort + '/' + action,
    {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        authorization: 'Bearer ' + key,
        ...(action === 'reload'
          ? { 'x-revision': arg, 'x-digest': digest }
          : {}),
      },
    },
  );
  if (response.status === 403)
    throw new SettingsError('Operator access denied');
  console.log(await response.text());
  if (!response.ok) process.exitCode = 1;
}
main().catch((error) => {
  console.error(
    error instanceof SettingsError
      ? error.message
      : process.argv[2] === 'init'
        ? 'Initialization failed. Check permissions and whether config/local already exists.'
        : 'Check configuration environment and local management availability',
  );
  process.exitCode = 1;
});
