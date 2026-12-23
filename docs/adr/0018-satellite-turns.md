# ADR-0018: Share satellite turns and authorize workstation household access

## Status

Accepted on 2026-12-22 for Phase 8.3. Extends [ADR-0015](0015-client-provisioning.md) and [ADR-0016](0016-local-home-assistant-mcp.md) for the host-run API. After verifying reads, the operator approved terminal and paired browser power and brightness commands for one dimmer.

## Context

The Phase 8.2 verifier used a temporary identity and one request. Interactive text and future speech need repeatable authentication, consistent device policies and bounded context across turns.

## Decision

Paired browsers use a separate same-origin route. The host checks the session against the pairing API before and after name lookup. Browser reads and writes have separate opt-ins. Browser writes apply to all paired local sessions and require exactly one writable light and no scenes. Terminal grants remain independent. Browser JavaScript receives no workstation token, writer key or Home Assistant credential. Compose API network isolation is unchanged.

Use one [satellite turn endpoint](../development/api.md#satellite-turns) for terminal input and future transcripts. Keep deterministic matching, target resolution and permission checks in the backend. Treat model output as terminal chat. The host reuses the workstation provisioning format with independent credentials and a local registry. Compose grants remain unchanged.

Require an operator grant in addition to the configured Home Assistant provider. Read the approved entity's friendly name, power and optional brightness from its REST snapshot. Lists and individual queries use the same power check and show a percentage only for an on light with valid brightness. Recheck the registry after lookup. Require one matching filtered MCP result and REST state for reads. Writes require both satellite scopes and the separate Phase 7 writer policy. Keep MCP writes disabled.

On 2026-12-22 the operator approved deterministic phrase aliases for typed and spoken input. The browser and server share the lighting grammar. Browser matching selects a transport only. The host reads the original message against its active settings, resolves targets and enforces grants. Paired browsers with lighting access can fetch custom templates without sending general conversation to the host. Configuration cannot register a new tool. Multiple conflicting interpretations require clarification. Model-based classification is deferred.

## Alternatives Considered

Sharing Compose keys across independent registries would make revocation inconsistent. Direct client access to Home Assistant would distribute privileged credentials. Giving each input mode its own tools would duplicate security policy.

## Consequences

The terminal can exercise the command path without audio or a language model. General chat requires a host-reachable Ollama model. The single-light limit remains until a broader MCP contract is reviewed. Phase 9 adds audio adapters around the same turn contract.

## Security and Operational Considerations

The API binds to loopback. Browser sessions cannot call the terminal endpoint. Registry changes invalidate terminal conversation references and key rotation clears terminal household grants. Sign-out revokes the browser session. A denied or uncertain action is never replayed. Disconnection cannot undo an already dispatched command. See [provisioning and rollback](../development/satellite.md) and the [trusted LAN decision](0017-trusted-home-network.md).

## Room isolation and delivery

Accepted on 2026-12-23 for integrated loopback clients. In Home Assistant identity mode, use the verified user credential for reads and writes. Keep device and area management in Home Assistant. Apply the existing API read and write policies to every satellite. Control defaults to read-only. Satellite-specific room routing is deferred. Keep the single-light deployment limit. Standalone terminals retain the local registry. Recheck authorization after lookup and before dispatch. Room membership grants no new entity or operation. Suppress duplicate turn IDs per session or terminal credential and matching spoken writes within three seconds. Keep bounded metadata in memory and never replay an uncertain command. See [authenticated turns](../development/api.md#authenticated-turns). API restart invalidates browser sessions and clears in-memory replay tracking.

## Spoken lighting summaries

Accepted on 2026-12-23. Keep wording separate from execution and verification. Local Ollama drafts one short sentence at temperature zero using normalized lighting facts. It receives no candidate sentences, tools or conversation history. The API validates the whole sentence against supported English phrasing, including the exact power state, percentage or group counts and a single light placeholder for individual readings. Only verified actions can use first-person execution claims. The API substitutes the device name after validation. The model receives no credentials, entity identifiers, device names or original user request in this step.

The API uses a deterministic description if generation exceeds 2.5 seconds, fails validation or is unavailable. This initial phrasing set is English only. Other configured languages skip model generation and retain English lighting text. Keep errors, clarification, unknown outcomes and unverified commands deterministic. Never retry an action because phrasing or playback failed. Detailed rows remain available in chat. Keep replies out of telemetry. [ADR-0020](0020-assistant-persistence.md) covers storage of the submitted message and final reply. Phase 13 covers optional troubleshooting history.
