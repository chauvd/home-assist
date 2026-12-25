# Assistant API

## Discover endpoints

Open the [local API reference](http://127.0.0.1:3000/api/docs) or import the [OpenAPI 3.0.3 document](http://127.0.0.1:3000/api/openapi.json) into a client. These links use the default host API port. With the Compose web proxy, use [the reference](http://127.0.0.1:4200/api/docs) or [JSON](http://127.0.0.1:4200/api/openapi.json) on the configured web port.

`GET /api` advertises both URLs in its `Link` header. Expand an operation to view parameters, body formats, responses and errors. The read-only reference works offline and never asks for credentials. Examples are synthetic. The document describes the public HTTP surface even when optional providers are disabled. The separate operator listener is excluded.

For each new controller route, add a description in [operations.ts](../../apps/assistant-api/src/app/openapi/operations.ts) and use `@ApiOperation('operationId')` on the handler. Nest supplies the path and method. Update request limits, responses and security metadata alongside runtime validation. Run `pnpm exec vitest run http.spec.ts` to check discovery and the reference.

## HTTP contracts

All routes below are GET requests under `/api`. Responses include a server-generated `X-Request-Id` and disable caching. Request logs contain the ID, duration and completion status. A disconnected client is logged as 499. The API omits raw URLs, credentials, bodies and household values from these logs.

| Path                         | Access               | Success                                                                                              |
| ---------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `/clients/me`                | Satellite            | Returns the workstation ID and granted scopes with a valid identity bearer key                       |
| `/health`                    | Local                | `{"status":"ok"}` without contacting providers                                                       |
| `/health/dependencies`       | Satellite or browser | `inference`, `recognition` and `synthesis` report ready, disabled, unavailable or busy as applicable |
| `/home/health`               | Reader               | `{"status":"ready"}` after authenticated REST and WebSocket ping                                     |
| `/home/lights/light.example` | Reader               | `entityId`, `state`, `brightness` (0–255 or null) and `area` (name or null)                          |

Dependency health also includes `inferenceReadiness` alongside `inference`. These match [model readiness and availability](README.md#local-chat) respectively. A failed residency probe reports unknown when metadata remains available.

The satellite identity endpoint reads the registry on each request. Compose sets `ASSISTANT_CLIENT_REGISTRY` to the mounted directory. Host APIs without it deny access. Missing, invalid or revoked credentials return 401, a missing identity scope returns 403 and unreadable registry state returns 503. See [provisioning](../deployment/README.md#workstation-identity). The API requires a satellite bearer key with the corresponding scope for identity, chat, diagnostics, speech recognition and synthesis. Both inference health and dependency health use the diagnostics grant. Liveness and documentation remain public on loopback.

A local browser can instead use `POST /api/browser/pair` with a JSON body containing the one-time `code` and optional boolean `speech` (default false). The API consumes the ticket in the API user's private pairing directory and sets a strict HttpOnly session cookie scoped to `/api`. The cookie permits chat and diagnostics. Opting into speech also permits `POST /api/speech/transcribe` and `POST /api/speech/synthesize`. `GET /api/browser/session` reports the paired status and speech flag. Changing that flag requires pairing again. Household authorization remains independent. `POST /api/browser/logout` clears the cookie and revokes the session. Requests must come from a same-origin browser on localhost or 127.0.0.1. Keep other services on that host trusted as cookies are shared across ports. See the [pairing steps](README.md#browser-satellite).

The API supplies `WHISPER_LANGUAGE` with every Wyoming transcription request. A conflicting language tag or incompatible writing system returns HTTP 422 with `language_mismatch`. No transcript is delivered for routing. The same writing-system check protects synthesis. Chat and spoken summaries use a server-side language instruction. Incompatible streamed text ends generation with `invalid_response` before the offending fragment is delivered. The writing-system check cannot distinguish languages that share an alphabet and can reject foreign names or quotations.

The speech probes request Wyoming service descriptions without transmitting audio. Discovery accepts up to 128 KiB of JSON metadata for an info event containing the voice catalog. Ordinary events retain the 16 KiB limit. Dependency outages do not change liveness. An approved light can report `unknown` or `unavailable`. A successful read does not establish that a command was executed.

Failures use JSON such as `{"error":"forbidden"}`. Invalid IDs return 400, disabled or unauthenticated home access 401, and unapproved lights 403. Four concurrent Home Assistant operations are allowed. Excess requests return 429. Provider failures return 503 and the five-second deadline returns 504. The provider rejects redirects, REST bodies above 64 KiB and WebSocket messages over 1,048,576 characters. A disconnect or shutdown cancels pending work.

Import types from `@home-assist/contracts`. The [chat endpoint](README.md#local-chat) streams newline-delimited `ChatEvent` records. A stream ends with `done` or `error`. A disconnect before either terminal event leaves an incomplete result. Discard incomplete output and explicitly start a fresh request if needed. No automatic replay or device actions are supported.

## Browser light controls

A paired lighting browser can fetch `GET /api/browser/phrases` from the host. The response contains only normalized custom templates and the active settings revision. For messages outside the built-in grammar the browser checks this catalog locally. A custom match submits the original text with `X-Phrase-Revision`. The host rejects stale revisions with 403 and independently parses and authorizes the message. If the host is unavailable, built-in routing and general chat remain usable. Custom aliases are unavailable until the host recovers.

With [paired browser access](satellite.md#paired-browser-satellite), `POST /api/browser/lights` uses the satellite turn format and HttpOnly cookie. The host checks loopback origin and validates pairing through `GET /api/browser/session` before and after lookup. Invalid sessions return 401. Disabled access, foreign origins, bearer authentication and unauthorized commands return 403.

[Browser writes](satellite.md#power-and-brightness) require an independent host opt-in and a single writable light. The route supports power and brightness only. An `action` response includes an `outcome` with the same semantics as terminal turns. Only `verified` indicates an acknowledged command and matching reported state. General conversation continues through the streaming endpoint.

## Satellite turns

`POST /api/satellite/turns` accepts a workstation bearer token with the identity scope. Browser cookies, reader keys and writer keys cannot authenticate this route. See [host provisioning](satellite.md). The shared contracts are `SatelliteTurn` and `SatelliteReply`.

```json
{
  "sessionId": "df0b95dc-1234-4f08-bc12-e6cbf82ee6b8",
  "message": "List lights"
}
```

Use a new UUIDv4 per conversation. Supply exactly one of `message` (1–4096 characters) or `reset: true`. Responses contain `kind` and `text`. Kinds are `chat`, `lights.list`, `lights.state`, `clarify`, `action`, `unavailable` and `reset`. Only `action` carries an `outcome`. Only `verified` indicates an acknowledged command and matching reported state. A successful HTTP response with `unavailable` indicates unknown state. Never automatically replay an action after a disconnect.

A `lights.list` reply includes a `lights` array sorted by friendly name, optionally grouped with on lights first. Each row has `name`, `state` (on or off) and optional integer `percent` (0 to 100) for an on light. The `text` field summarizes the light or gives counts for a group. Use the structured rows for individual readings. Queries such as `How bright is it?` return `lights.state`. A single light includes a rounded percentage when on and reported.

Both browser and terminal turns use the [local reply policy](../adr/0018-satellite-turns.md#spoken-lighting-summaries). Use `text` for speech and as a display fallback when there is no visualization. Use `kind`, `outcome` and `observed` for program logic. Wording may vary. Local Ollama drafts a sentence from normalized results. The API substitutes the light name after validation and falls back to factual wording if the draft is inconsistent, unavailable or late.

In integrated mode without Home Assistant sign-in this endpoint uses the terminal registry mounted at `ASSISTANT_TURN_REGISTRY`. The Compose workstation key does not inherit household permissions. Browser lighting uses the paired session on `/api/browser/lights`. Optional local tool selection is internal to the existing endpoints.

Chat requires `chat`. Listing or reading requires `home.read`. Power and brightness also require `home.write` and Phase 7 writer authorization. Sessions are isolated by identity, registry revision and UUID. The host allows 32 active conversations with a ten-minute idle timeout and one pending turn each. Invalid bodies return 400, invalid credentials 401, missing grants 403 and concurrent turns 429. Reset clears the current chat history and light reference.

## Read-only agent

`POST /api/agent` accepts one JSON turn. All modes require the existing local reader bearer key and the host configuration below. The default Docker deployment has no reader credential and returns 401. For standalone model chat without home configuration use [local chat](README.md#local-chat).

| Request body                                                         | Result                                  |
| -------------------------------------------------------------------- | --------------------------------------- |
| `{"message":"list lights"}`                                          | Sorted approved entity IDs              |
| `{"message":"list areas"}` or `{"tool":"areas.list","arguments":{}}` | Distinct area names for approved lights |
| `{"message":"What is the state of light.example?"}`                  | Normalized light state and area         |
| `{"message":"Where is light.example?"}`                              | Assigned area or null                   |
| `{"tool":"lights.list","arguments":{}}`                              | The same approved list                  |
| `{"tool":"lights.state","arguments":{"entityId":"light.example"}}`   | The same state as the text request      |
| `{"tool":"lights.area","arguments":{"entityId":"light.example"}}`    | The same area as the text request       |
| `{"mode":"chat","message":"Explain daylight saving time."}`          | Model text with no access to tools      |

Import `AgentRequest` and `AgentResponse` from `@home-assist/contracts`. The response `kind` identifies the tool or chat. Treat chat text as untrusted content. It cannot confirm a device action. No tool results are supplied to the model. Area listing uses the Home Assistant [entity registry batch lookup](https://github.com/home-assistant/core/blob/dev/homeassistant/components/config/entity_registry.py) and skips missing entries and unassigned rooms.

The default `home` mode recognizes a limited set of exact phrases. Use a full light ID. Ambiguous requests, unsupported operations and unapproved entities are denied with 403. Invalid argument shapes return 400. There is no fallback to inference. A turn invokes at most one registered read with no retries. State and area calls share the Home Assistant deadline and concurrency policy. Chat uses the configured model deadline and limits output to 16,384 UTF-16 code units. Closing the connection cancels pending work.

The API emits an `agent.request` event for authenticated turns with a request ID, registered operation or `unrecognized`, and outcome. It excludes prompts, arguments, device IDs, area names and responses. A completed read can report an unavailable device.

### Optional conversation sessions

Chat is stateless by default. To start a session send `{"mode":"chat","message":"Hello","sessionId":"new"}`. Supply the returned `sessionId` with each subsequent chat message. Send `{"endSession":"<session-id>"}` alone to discard it. Keep the ID private. The current local deployment has one reader identity and no per-person isolation.

Sessions retain at most four complete user and assistant exchanges and 24,576 UTF-16 code units in memory. They expire after ten idle minutes or API shutdown. A failed turn adds no history. Up to 32 sessions can exist, with one pending turn per session. Busy sessions and capacity limits return 429. Expired or missing IDs return 404.

Keep the system instruction in `agent/sessions.ts`. Only the server supplies roles and prior messages. Clients cannot set prompts, submit role arrays or attach a session to a tool.

## Optional lighting writer

**This endpoint can operate physical devices.** Verify read access first using the instructions below. Keep these settings unset to disable commands. The existing reader key cannot authorize writes.

1. Confirm every target is an individual light. Check linked automations and scene membership in Home Assistant. Keep groups, appliances and sensitive loads off the lists.
2. Generate a distinct 32-byte random writer key in a private directory outside the checkout. Use the reader key generation procedure below with a different file path and `ASSISTANT_WRITER_KEY_FILE`. Supply its absolute path to the host API. Restrict file access to trusted local operators.
3. Set `HOME_ASSISTANT_WRITABLE_LIGHTS` to a comma-separated subset of `HOME_ASSISTANT_APPROVED_LIGHTS`. Optionally set `HOME_ASSISTANT_LIGHTING_SCENES` to individual approved scene IDs. Omit the variable for no scenes. Restart the host API. The Home Assistant account must have permission to perform the selected actions.
4. Use the writer key as a bearer credential only on `POST /api/agent/actions`. Keep it out of browser storage and model context. Revoke access by unsetting all three writer settings and restarting the API.

Each JSON request contains either one exact message or one structured call. Use lowercase commands. The following examples use synthetic targets.

| Message                               | Equivalent structured request                                                            |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `turn on light.example`               | `{"tool":"lights.on","arguments":{"entityId":"light.example"}}`                          |
| `turn off light.example`              | `{"tool":"lights.off","arguments":{"entityId":"light.example"}}`                         |
| `set light.example brightness to 128` | `{"tool":"lights.brightness","arguments":{"entityId":"light.example","brightness":128}}` |
| `activate scene.example`              | `{"tool":"scenes.activate","arguments":{"entityId":"scene.example"}}`                    |

Brightness accepts integers from 1 through 255. Use the off command for zero. Scenes must expose one to sixteen members in `attributes.entity_id`. Every member must be an approved writable light. Preflight rejects unavailable lights and groups exposing membership. Only one action runs at a time. The deadline is ten seconds.

Inspect `ActionResult.outcome` even for HTTP 200. The audit event `agent.action` includes the request ID, registered operation and outcome.

| Outcome        | Meaning                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `not_executed` | The service call was never dispatched. Check availability before making a fresh request.                                                                                |
| `unknown`      | Delivery or acceptance is uncertain. Check Home Assistant before acting again.                                                                                          |
| `executed`     | Home Assistant returned a successful service response. Readback did not verify the requested result.                                                                    |
| `verified`     | Home Assistant reported matching light state and brightness where applicable, or a newer scene activation timestamp. Scene member states are not verified individually. |

Light actions and satellite replies can include `observed` with the last valid post-command `state` (on or off) and optional integer `brightness` (0–255). A matching reading alone cannot resolve uncertain delivery or prove a physical transition.

Never automatically retry commands. Cancellation after dispatch cannot undo an action. See [ADR-0010](../adr/0010-agent-lighting-policy.md) for the policy and confirmation boundaries.

## Optional HAOS verification on Windows

Use a trusted workstation. The following procedure applies to a separate host API. For Docker access to the HAOS VM, see the [household override](../deployment/README.md#integrated-household-api). No credential is required to run the offline tests.

1. Set the VM origin directly on the trusted home LAN. [ADR-0017](../adr/0017-trusted-home-network.md) allows HTTP to loopback, private IPv4 or a single-label `.local` name resolving to private IPv4. HTTP exposes tokens and data to interception. REST and WebSocket also support a trusted HTTPS origin. Keep certificate validation enabled.
2. Create a dedicated non-admin Home Assistant account with the required read access. Store its long-lived token as a single UTF-8 line in a private file outside the checkout. Restrict the directory to the API operator. Keep the token out of shell commands, chat, browser storage and Git.
3. Confirm the entity controls lighting. Set the four variables in a PowerShell session, replacing the synthetic origin, paths and ID below. The client key is generated once. The command refuses to overwrite an existing file.

```powershell
$env:HOME_ASSISTANT_URL = 'http://homeassistant.local'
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

The reader uses `Authorization: Bearer <client-key>`. Keep this key separate from the writer key, operator key and Home Assistant token. All four reader settings are startup-only. Remove both reader and writer settings to disable home access. Each allowlist accepts up to 128 unique comma-separated IDs. To revoke reader access replace the client key and restart the host API. See [ADR-0009](../adr/0009-read-only-home-access.md).

## Home Assistant identity

Use `GET /api/browser/auth` from the same local origin to discover `local` or `home-assistant`. In Home Assistant mode post `{ "speech": true, "satellite": true }` and optional profile `id` to `/api/browser/login`. Navigate to the returned authorization URL. The API verifies the single-use state and HttpOnly callback cookie, exchanges the code with PKCE, resolves the authenticated user via `auth/current_user`, and redirects to the local UI. Same-origin checks still protect the session and logout endpoints. The callback accepts only an outstanding five-minute flow. The browser never receives Home Assistant bearer credentials from the API.

Non-browser clients send a separately registered Home Assistant bearer token. The API verifies the token fingerprint and current user. It rejects mixed browser and machine credentials. Home Assistant identity is required again on each protected operation. User tokens are used for satellite reads and writes. Scope and entity checks still apply.

## Authenticated turns

The integrated loopback API accepts Home Assistant browser sessions. The session endpoint adds `homeAuthenticated: true` for named registrations. The legacy split lighting API rejects those sessions. On `POST /api/browser/lights` and Home Assistant authenticated `POST /api/satellite/turns` send a fresh UUID v4 in `X-Turn-Id` for each intentional turn. Preserve the same value on retransmission. It is required for Home Assistant sessions. Unassigned integrated clients also receive replay protection when supplying the header. Set `X-Voice-Turn: 1` for voice input. Both headers are untrusted and confer no access.

The API reserves IDs before dispatch for the lifetime of the pairing. Duplicate IDs return 409. At 4096 IDs the session fails closed with 503 until a fresh sign-in. Machine IDs are retained per fingerprint until API restart or credential replacement. The existing 32-session and eight-hour limits remain. Equal resolved voice writes from authenticated clients within three seconds also return 409, even with different IDs. Failed attempts may consume a reservation. No responses or audio are replayed. Check state after an uncertain outcome. New pairings do not inherit old request IDs.

## Account records

Send optional `exchange` metadata with chat or lighting requests. Use a fresh UUID v4 `id` per exchange and a UUID v4 `conversationId` until New chat. Include the original `transcript` only for voice. IDs carry no permissions. Never reuse a lighting reference or authentication session as a browser history identifier.

- `POST /api/browser/feedback` accepts JSON containing a saved exchange `id` and either `feedback` (up, down or null) or a standalone `reaction`. Authenticated account owners only. Manual correction changes the vote while retaining the latest spoken reaction. An authenticated headless satellite can also send a standalone voice reaction via `/api/satellite/turns` with the same sessionId, X-Voice-Turn set to 1 and a fresh X-Turn-Id. A feedback result has empty text and requires no spoken response.
- `POST /api/browser/recording` accepts one canonical microphone WAV from a signed-in speech-enabled browser with the exchange UUID in X-Turn-Id within two minutes of saving the voice turn. The same route with a JSON id returns owner-only audio/wav. Missing and foreign records both return 404. Do not retry or replay device commands if saving fails.

Use same-origin `POST /api/browser/profile` with a current Home Assistant browser session and JSON. Successful operations return the sort string `order` and the `memory` and `history` record arrays. Each record contains an ID, message, nullable reply and creation and expiry timestamps. The server derives the owner from the session. No user ID is accepted. Responses are non-cacheable.

| Action                                                | Additional fields                      |
| ----------------------------------------------------- | -------------------------------------- |
| `review`, `clearHistory`, `clearMemory`, `resetOrder` | None                                   |
| `startTracing`, `stopTracing`, `clearAudit`           | None                                   |
| `order`                                               | `value` of `name` or `on-first`        |
| `remember`                                            | `value` of 1 to 256 characters         |
| `forget`, `deleteTurn`                                | `id` from the corresponding collection |

The profile also returns `events` with kind, turnId, created, expires and details. Consent has a null turn ID. Audit and trace entries share the server request ID. Review returns up to 101 rows with active consent first. Starting enables seven days of troubleshooting. Stopping clears consent and traces. Clearing activity deletes audit entries only.

The API returns 400 for malformed requests, 401 or 403 for unauthorized access, 429 for a full memory list and 503 when storage is unavailable. See [retention and privacy](README.md#history-and-memory). Internal speech summaries use `purpose: "speech-summary"` on inference requests to prevent duplicate history and memory injection.
