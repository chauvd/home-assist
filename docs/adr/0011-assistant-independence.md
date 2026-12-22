# ADR-0011: Keep the assistant independent of Home Assistant

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

General conversation should remain available during home automation outages. Native Assist overlaps with speech and intent handling.

## Decision

The assistant owns sessions, personality, model selection and authorization. Home Assistant owns device state, areas, scenes and execution. Evaluate native Assist intents with simulated devices before duplicating command handling. Reuse local Wyoming services where secure connectivity permits.

## Alternatives Considered

An Assist-only pipeline ties general chat to Home Assistant availability. Reimplementing device integrations duplicates its responsibilities.

## Consequences

Phase 9 tests general questions during a Home Assistant outage and deterministic lighting during an inference outage.

## Security and Operational Considerations

Keep [ADR-0010](0010-agent-lighting-policy.md) in force. Reject native paths that could execute before authorization or bypass verification. [Wyoming isolation](0007-local-speech.md) remains in force. Sharing with HAOS requires a separately approved network design.
