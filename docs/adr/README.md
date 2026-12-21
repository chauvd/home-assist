# Architecture decision records

Document significant decisions in `NNNN-short-title.md`. Mark pending proposals as proposed and link superseded decisions to their replacements. Follow the [documentation standards](../../AGENTS.md#25-documentation-standards).

## Bootstrap decisions

These records capture established repository decisions. Acceptance describes the architecture. The [roadmap](../development/ROADMAP.md) tracks implementation and verification.

- [ADR-0001 — Use one Nx workspace with pnpm and strict TypeScript](0001-nx-workspace.md)
- [ADR-0002 — Separate the browser client from the trusted API](0002-application-boundaries.md)
- [ADR-0003 — Keep Home Assistant authoritative for device state and execution](0003-local-automation.md)
- [ADR-0004 — Validate changes locally and in CI](0004-change-validation.md)

## Template

```text
# ADR-NNNN: Decision Title

## Status

## Context

## Decision

## Alternatives Considered

## Consequences

## Security and Operational Considerations
```
