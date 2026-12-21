# Assistant API

## Discover endpoints

Open the [local API reference](http://127.0.0.1:3000/api/docs) or import the [OpenAPI 3.0.3 document](http://127.0.0.1:3000/api/openapi.json) into a client. These links use the default host API port. With the Compose web proxy, use [the reference](http://127.0.0.1:4200/api/docs) or [JSON](http://127.0.0.1:4200/api/openapi.json) on the configured web port.

`GET /api` advertises both URLs in its `Link` header. Expand an operation to view parameters, body formats, responses and errors. The read-only reference works offline and never asks for credentials. Examples are synthetic. The document describes the public HTTP surface even when optional providers are disabled. The separate operator listener is excluded.

For each new controller route, add a description in [operations.ts](../../apps/assistant-api/src/app/openapi/operations.ts) and use `@ApiOperation('operationId')` on the handler. Nest supplies the path and method. Update request limits, responses and security metadata alongside runtime validation. Run `pnpm exec vitest run http.spec.ts` to check discovery and the reference.

## HTTP contracts

All routes below are GET requests under `/api`. Responses include a server-generated `X-Request-Id` and disable caching. Request logs contain the ID, duration and completion status. A disconnected client is logged as 499. The API omits raw URLs, credentials, bodies and household values from these logs.

| Path                         | Access | Success                                                                                              |
| ---------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| `/health`                    | Local  | `{"status":"ok"}` without contacting providers                                                       |
| `/health/dependencies`       | Local  | `inference`, `recognition` and `synthesis` report ready, disabled, unavailable or busy as applicable |
| `/home/health`               | Reader | `{"status":"ready"}` after authenticated REST and WebSocket ping                                     |
| `/home/lights/light.example` | Reader | `entityId`, `state`, `brightness` (0–255 or null) and `area` (name or null)                          |

The speech probes request Wyoming service descriptions without transmitting audio. Dependency outages do not change liveness. An approved light can report `unknown` or `unavailable`. A successful read does not establish that a command was executed.

Failures use JSON such as `{"error":"forbidden"}`. Invalid IDs return 400, disabled or unauthenticated home access 401, and unapproved lights 403. Four concurrent Home Assistant operations are allowed. Excess requests return 429. Provider failures return 503 and the five-second deadline returns 504. The provider rejects redirects, REST bodies above 64 KiB and WebSocket messages over 1,048,576 characters. A disconnect or shutdown cancels pending work.

Import types from `@home-assist/contracts`. The [chat endpoint](README.md#local-chat) streams newline-delimited `ChatEvent` records. A stream ends with `done` or `error`. A disconnect before either terminal event leaves an incomplete result. Discard incomplete output and explicitly start a fresh request if needed. No automatic replay or device actions are supported.

## Optional HAOS verification on Windows

Use a trusted workstation. The Docker API cannot reach the HAOS VM. Run the host API directly and leave Docker networking unchanged. No credential is required to run the offline tests.

1. Configure a trusted HTTPS origin for the VM, or use an existing secure tunnel terminating on loopback. The API accepts HTTP only for loopback. Do not disable certificate validation.
2. Create a dedicated non-admin Home Assistant account with the required read access. Store its long-lived token as a single UTF-8 line in a private file outside the checkout. Restrict the directory to the API operator. Keep the token out of shell commands, chat, browser storage and Git.
3. Confirm the entity controls lighting. Set the four variables in a PowerShell session, replacing the synthetic origin, paths and ID below. The client key is generated once. The command refuses to overwrite an existing file.

```powershell
$env:HOME_ASSISTANT_URL = 'https://home.example.invalid:8123'
$env:HOME_ASSISTANT_TOKEN_FILE = Join-Path $HOME 'private/ha.token'
$env:ASSISTANT_CLIENT_KEY_FILE = Join-Path $HOME 'private/reader.key'
$env:HOME_ASSISTANT_APPROVED_LIGHTS = 'light.example'
node -e "require('node:fs').writeFileSync(process.env.ASSISTANT_CLIENT_KEY_FILE,require('node:crypto').randomBytes(32).toString('hex'),{flag:'wx',mode:0o600})"
pnpm nx serve assistant-api
```

4. In a second shell set the same client key path and, if customized, the API port. Confirm the intended API owns the loopback port before sending credentials. Run the check with the specific approved entity ID.

```powershell
$env:ASSISTANT_CLIENT_KEY_FILE = Join-Path $HOME 'private/reader.key'
node scripts/test-assistant-home.mjs light.example
```

The script sends the client key only to the local API, checks the returned state shape and reports whether an area resolved. It does not print the light state or room name. Verify that the area assignment matches your expectations in Home Assistant. If a registry fails, check account permissions and the installed version before changing access. No Home Assistant service call or hardware change is made.

The reader uses `Authorization: Bearer <client-key>`. Keep this key separate from the operator key and the Home Assistant token. All four environment settings are startup-only. Omit them together to disable access. The allowlist accepts up to 128 unique comma-separated lighting IDs. To revoke access replace the client key and restart the host API. See [ADR-0009](../adr/0009-read-only-home-access.md).
