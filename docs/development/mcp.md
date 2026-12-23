# MCP walkthrough - read a simulated desk light

## Phase 9.1 provider selection

The [local provider decision](../adr/0019-local-mcp-providers.md) keeps the official Home Assistant server. The [catalog](../../apps/assistant-api/src/app/mcp/catalog.ts) accepts up to four independent provider sessions. A fresh listing creates provider-qualified handles. It rejects partial catalogs, duplicate names, schema drift, missing read-only hints and unreviewed output formats. An unavailable provider contributes no handles. Each catalog permits one execution. The host supplies the arguments and validates the result. A catalog grants no new privileges.

The Ollama adapter uses [native tool calling](https://docs.ollama.com/capabilities/tool-calling) to choose between power and brightness for a single locally resolved question. These are two views of one filtered read. Brightness comes from the REST reference and MCP must agree on power. The model gets no service parameters or credential. The normal chat stream still rejects tool calls. Power and brightness changes remain deterministic REST operations.

Enable selection in the [integrated Docker deployment](../deployment/README.md#integrated-household-api). The paired browser and terminal use the same API. A request such as "Is the study dimmer still lit?" needs one exact approved label in the question. The backend resolves that name, checks the caller, refreshes discovery and asks the local model only for a read type. The caller must still be authorized after selection. A rejected or unavailable selection cannot fall through to a write. The model cannot create an implicit target for a future command. Direct commands and exact aliases do not need the model.

To validate after separate hardware approval, try `List lights` and ask a question using the approved name. Check for a `satellite.read_selection` event with the matching operation and request ID. The log contains no transcript. An off dimmer reports off because its current brightness may be absent. Use a paired session or the registered terminal key. Do not publish Ollama or send the Home Assistant token to the browser.

Run the deterministic checks without devices or a model from the repository root.

```powershell
pnpm exec vitest run apps/assistant-api/src/app/mcp/catalog.spec.ts apps/assistant-api/tests/mcp/haos.spec.mts apps/assistant-api/src/app/inference/ollama.provider.spec.ts apps/assistant-api/src/app/agent/satellite.spec.ts
```

Run this exercise from the repository root after [workspace setup](README.md#setup). The [official TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) client and server packages are pinned to 2.6.0 with the client available to the API and the server used only for tests. Zod supplies runtime validation and JSON Schema. The exercise needs Node.js 26 and no other running services.

## 1. Identify each role

| Role           | Exercise                            | Planned deployment                             |
| -------------- | ----------------------------------- | ---------------------------------------------- |
| Request source | A fixed `lights.state` request      | A satellite authenticated to the Assistant API |
| Host           | The demo program                    | The custom agent in the Assistant API          |
| MCP client     | Local TypeScript client             | Server-side Home Assistant integration         |
| MCP server     | A child process simulating one lamp | Home Assistant's existing MCP server           |
| Transport      | Standard input and output (stdio)   | Authenticated local HTTP after network review  |

The host decides what the caller may request. The client speaks the protocol. The server implements the operation. No language model is needed to exercise this boundary.

## 2. Create a server and register a tool

Open [lamp.mts](../../apps/assistant-api/tests/mcp/lamp.mts). Find `new McpServer` and then `server.registerTool`. The tool has a name, description, input schema, output schema and handler. The SDK handles message parsing and schema validation. The handler returns a text block for human readers and structured data for software.

The handler reads a constant. It cannot contact Home Assistant. Its `readOnlyHint` describes intended behavior to clients. The client must still enforce its own policy.

The [stdio entry point](../../apps/assistant-api/tests/mcp/server.mts) connects the same lamp server over stdio. The client launches this process automatically. Running the server alone leaves it waiting for protocol messages. Keep server logs off stdout because the SDK uses it to send replies.

## 3. Discover the tool

```powershell
pnpm mcp:demo list
```

Follow [demo.mts](../../apps/assistant-api/tests/mcp/demo.mts) into [client.mts](../../apps/assistant-api/tests/mcp/client.mts). The client starts the fixed server program, connects and calls `listTools()`. Look for these details in the printed JSON.

- `name` is the identifier the client must call.
- `inputSchema` requires exactly one field. Its `const` restricts the entity to `light.demo_desk`.
- `outputSchema` permits the same entity and a state of `on` or `off`.

Discovery has not read the lamp. The client checks both schemas against its own reviewed contract. The exercise deliberately rejects additional tools and pagination. A real catalog will need bounded pagination and individual tool review.

## 4. Call the tool

```powershell
pnpm mcp:demo
```

The demo constructs a request using the existing agent contract. Compare the two objects below. The first uses our application's operation name. The second is the argument to the SDK's `callTool` method.

```json
{ "tool": "lights.state", "arguments": { "entityId": "light.demo_desk" } }
```

```json
{ "name": "read_light", "arguments": { "entityId": "light.demo_desk" } }
```

The client checks `isError` and validates `structuredContent` before reporting a state. It never infers the answer from free text. The client closes the connection in a `finally` block. See the [MCP tool protocol](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) for examples of `tools/list` and `tools/call`.

## 5. Try a denial

```powershell
pnpm mcp:demo deny
```

The requested ID changes to `light.other`. The client refuses it before discovery or invocation. Exit code 1 is expected. The [tests](../../apps/assistant-api/tests/mcp/client.spec.mts) also bypass this client check to verify the server independently rejects an invalid target.

## 6. Make a small change

In `lamp.mts`, change the fixture state from `on` to `off` and rerun the default command. The answer changes while the tool contract stays the same. Then change only the server's entity ID. Discovery should fail because the new contract exceeds the client's approval. Restore the original values and run the tests.

```powershell
pnpm exec vitest run apps/assistant-api/tests/mcp/client.spec.mts
```

## 7. Switch to Streamable HTTP

Run each exercise separately.

```powershell
pnpm mcp:http
pnpm mcp:http deny
pnpm mcp:http unauthorized
```

The [HTTP demo](../../apps/assistant-api/tests/mcp/http-demo.mts) creates a [temporary HTTP server](../../apps/assistant-api/tests/mcp/http-server.mts) on an unused loopback port, generates a disposable bearer token in memory and closes the listener on exit. It registers the same `read_light` tool as the stdio exercise. With [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), requests travel to an endpoint instead of over a child process's pipes.

Follow the successful trace in order.

| Method                      | What happened                                                         |
| --------------------------- | --------------------------------------------------------------------- |
| `initialize`                | Client and server negotiated the protocol and capabilities.           |
| `notifications/initialized` | The client signaled that setup finished.                              |
| `tools/list`                | The client retrieved the catalog and reviewed its schemas.            |
| `tools/call`                | The client requested one state and validated the structured response. |

The normalized response includes `null` for brightness and area because the fixture reports neither. The two negative commands intentionally exit with code 1. In `deny`, the client rejects an unapproved light before connecting. In `unauthorized`, the server rejects an incorrect bearer token before accepting an MCP method.

The [API reader](../../apps/assistant-api/src/app/mcp/http.ts) accepts a fixed loopback or trusted home LAN HTTP endpoint, a server-side bearer credential and a reviewed mapping. It opens a fresh connection for each read, rejects redirects, bounds response data to 256 KiB across the exchange and applies a five-second deadline. The caller can cancel. Failed reads return no invented state. The simulator and the isolated live verifier provide separate mappings. The [host satellite](satellite.md) uses the reviewed Core mapping when ASSISTANT_SATELLITE_MCP is enabled. Compose remains isolated.

## 8. Follow a request through the real agent

```powershell
pnpm exec vitest run apps/assistant-api/tests/mcp/http.spec.mts
```

The [integration test](../../apps/assistant-api/tests/mcp/http.spec.mts) starts a temporary NestJS application with the existing reader guard, agent controller, agent service and HomeService. It injects the MCP reader in place of the household provider. A test client sends `status of light.demo_desk` to `POST /api/agent`. The agent resolves `lights.state` deterministically. HomeService checks the approved entity before the MCP client discovers any tools. The test verifies that the model is never invoked and that denied requests trigger zero MCP methods.

There are two different credentials in this test. The simulated caller presents a reader key to the API. Only the API presents the other token to the MCP server. This does not grant a satellite household access.

## 9. Check failure handling without hardware

```sh
pnpm exec vitest run apps/assistant-api/tests/mcp
```

The HTTP suite also runs a simulated satellite with the workstation credential verifier and an isolated [verification guard](../../apps/assistant-api/src/app/mcp/verification.guard.ts). Chat permission alone cannot read a light. The operator can grant one state request for a specific light within 60 seconds. Consumption happens before discovery, so an outage cannot leave a reusable permission. Registry changes, revocation and expiration invalidate access. The guard rejects area, inventory and chat operations. The one-use verification guard is separate from the persistent workstation grants in Phase 8.3.

When the temporary server stops, a state request returns HTTP 503 and the state is unknown. A deadline returns 504. Keep the previous reading out of the answer. Check the endpoint, credential validity and exposed tools before a fresh read. Each request opens a new connection and repeats discovery. Local chat continues independently.

The [write simulation](../../apps/assistant-api/tests/mcp/writes.spec.mts) uses an in-memory MCP server. Phase 7 rejects an unapproved light before execution. An acknowledgment means executed, and only matching independent state means verified. A lost acknowledgment leaves the outcome unknown. Never retry it through another provider. Retain the existing REST writer and independent state check for Phase 9. The simulated switch has no deployment path.

## 10. Prepare for Home Assistant

Check the installed Home Assistant Core version and look under **Settings > System > AI** for the MCP settings. For this step, inspect only. Check whether the main URL offers **Read-only** and a choice of tool sets. The main endpoint is `/api/mcp`. The individual `/api/mcp/assist` URL does not inherit its read-only setting. Keep credentials and household URLs private. If those controls are missing, record the version and leave the integration unchanged.

`read_light` is an invented teaching tool. The actual server may expose different tools or broader context. Inspect the installed [Home Assistant MCP integration](https://www.home-assistant.io/integrations/mcp_server/) and review whether it can return a single approved state safely. Do not substitute real entity IDs or credentials into this exercise. See [ADR-0016](../adr/0016-local-home-assistant-mcp.md) for the verification boundary. No network route, new grant or physical action is enabled by this exercise.

For the authorized live check, record the Core version and review the main endpoint with **Expose all AI tools** off, only **Device control** selected, **Read-only** on and only the approved light exposed. Stop if the catalog or output would include unrelated household data. Compare one agent read with Home Assistant state and check the audit for zero writes. Record only the outcome in the roadmap.

After testing, stop the temporary client and API, remove the temporary grant and revoke disposable test tokens. Restore previous exposure settings and disable MCP if enabled solely for this check. Verify that manual Home Assistant controls remain available.

## 11. Inspect the catalog over the trusted home LAN

Use the host workstation on your trusted home network. No SSH service, tunnel, fingerprint or Docker networking change is required. [ADR-0017](../adr/0017-trusted-home-network.md) allows plaintext HTTP for this connection. Anyone able to intercept it could obtain the token or change responses. Keep the credential in a [private non-admin token file](api.md#optional-haos-verification-on-windows) outside the checkout.

Set the actual origin, including the port if needed, and run the anonymous REST check. Expect 401. A browser GET on the MCP endpoint can return 405. Neither response validates authentication or tool access.

```powershell
$env:HOME_ASSISTANT_URL = 'http://homeassistant.local'
curl.exe --noproxy "*" -sS -o NUL -w "%{http_code}" "$env:HOME_ASSISTANT_URL/api/"
```

The following command reads the token file and contacts only the main MCP endpoint. It lists tool names, input counts, output schema availability and read-only hints without invoking any tool. Review the schemas and scope separately before binding a tool.

```powershell
$env:HOME_ASSISTANT_TOKEN_FILE = Join-Path $HOME 'private/ha.token'
node scripts/inspect-haos-mcp.mts
```

Use a private IPv4 address if local name resolution fails. A single-label `.local` name must resolve to a private IPv4 address. The client connects to that address directly, so use the direct Core port if a proxy depends on the hostname. For 401 responses from the authenticated command, check the token locally. Keep credentials out of chat and logs.

If SSH was enabled solely for this experiment, remove its temporary authorized key and restore the previous forwarding and network settings. The [optional tunnel launcher](../../scripts/haos-tunnel.ps1) and its offline test remain available for an explicitly configured loopback tunnel.

### Core 2026.12.3 review

The [Core tool implementation](https://github.com/home-assistant/core/blob/2026.12.3/homeassistant/components/homeassistant/llm.py#L233-L375) allows partial name matches for `homeassistant__GetLiveContext`. An unfiltered call can return all exposed entities. Its output lists names and domains without a guaranteed entity ID. Treat discovery of this tool alone as insufficient evidence of an exact target. Never fall back to an unfiltered query or infer identity from a matching on/off state. If no suitably scoped contract is available, stop before calling a tool and record the limitation.

## 12. Run a single authorized live read

Run only with explicit permission for one light and the restricted HAOS configuration above. Use the same origin and private token file as in step 11. Replace the example with the exact approved entity ID in your local session.

```powershell
$env:HOME_ASSISTANT_APPROVED_LIGHTS = 'light.example'
pnpm exec vitest run --config apps/assistant-api/tests/mcp/live.config.mts
```

This separate configuration is excluded from ordinary test discovery. The [verifier](../../apps/assistant-api/tests/mcp/verify.live.mts) obtains the approved entity's REST name and reference state, creates a temporary loopback NestJS API, and issues one simulated satellite request through the agent. No writer, browser session, persistent grant or model is connected. The grant expires after 60 seconds and is consumed before discovery. Cleanup closes the API and revokes the grant even on failure.

The [Core binding](../../apps/assistant-api/src/app/mcp/haos.ts) rechecks discovery and submits the exact entity ID as the name filter with the light domain. It rejects other tools, changed input schemas, ambiguous results, extra entities, mismatched names and unknown states. This relies on exposing only the approved light. Duplicate names or aliases can prevent reliable matching. Keep that restriction in place. An unavailable or changing state fails verification. Investigate the exposure settings and REST identity before authorizing another run. Never retry without filters.

On Core 2026.12.3, four tools were advertised. Only the filtered light read was invoked. Date/time, media and to-do tools remain inaccessible through this binding. Phase 9 keeps the deterministic REST writer behind a separate authorization decision.
