# ADR-0003: Keep Home Assistant authoritative for device state and execution

## Status

Accepted on 2026-12-20.

## Context

Household automations must continue when the conversational assistant, local inference or internet access is unavailable. A model can misunderstand a request or propose an unsafe action.

## Decision

Home Assistant owns device integration, state, scenes and automations. Home Assist will interpret requests locally and use a backend provider to call supported Home Assistant APIs. Keep inference behind a separate provider with no automatic cloud fallback.

## Alternatives Considered

A second device registry could diverge from Home Assistant. Routing all automation through a conversational agent would make routine controls depend on inference availability.

## Consequences

The assistant must query authoritative state and distinguish requested, executed and verified actions. When a result is uncertain, report that uncertainty and avoid blind retries. Device and inference integrations are planned work in the [roadmap](../development/ROADMAP.md).

## Security and Operational Considerations

Apply the [device safety policy](../../AGENTS.md#14-physical-device-safety) before execution. Validate tool arguments and allow only explicitly classified entities and approved actions. A model suggestion or a recognized voice cannot grant permission. Keep Home Assistant credentials on the backend.
