# ADR-0011: Keep the assistant independent of Home Assistant

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

General conversation should remain available during home automation outages. Native Assist overlaps with speech and intent handling.

## Decision

The assistant owns sessions, personality, model selection and authorization. Home Assistant owns device state, areas, scenes and execution. Evaluate native Assist intents with simulated devices before duplicating command handling. Reuse local Wyoming services where secure connectivity permits.

## Phase 9 evaluation on 2026-12-22

Home Assistant offers [built-in intents](https://developers.home-assistant.io/docs/intent_builtin/) for state, power and brightness. The [conversation API](https://developers.home-assistant.io/docs/intent_conversation_api/) can report targets after an action. That response arrives too late to enforce this application's per-target grant before dispatch. An area or group can also include more lights than the grant covers.

With a simulated desk light and an unapproved hall light, the shared resolver admitted a single desk brightness action and refused the hall, a combined target and duplicate aliases. A native conversation request for those same names would delegate target selection to Home Assistant. Keep the filtered MCP read and single REST write followed by state verification. No native command was sent. Reuse the existing Wyoming services through the paired API. No new HAOS network path or grant is required.

## Alternatives Considered

An Assist-only pipeline ties general chat to Home Assistant availability. Reimplementing device integrations duplicates its responsibilities.

## Consequences

Phase 9 tests general questions during a Home Assistant outage and deterministic lighting during an inference outage.

## Security and Operational Considerations

Keep [ADR-0010](0010-agent-lighting-policy.md) in force. Reject native paths that could execute before authorization or bypass verification. [Wyoming isolation](0007-local-speech.md) remains in force. Sharing with HAOS requires a separately approved network design.
