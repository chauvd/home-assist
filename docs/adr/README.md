# Architecture decision records

Document significant decisions in `NNNN-short-title.md`. Mark pending proposals as proposed and link superseded decisions to their replacements. Follow the [documentation standards](../../AGENTS.md#25-documentation-standards).

## Bootstrap decisions

These records capture established repository decisions. Acceptance describes the architecture. The [roadmap](../development/ROADMAP.md) tracks implementation and verification.

- [ADR-0001 — Use one Nx workspace with pnpm and strict TypeScript](0001-nx-workspace.md)
- [ADR-0002 — Separate the browser client from the trusted API](0002-application-boundaries.md)
- [ADR-0003 — Keep Home Assistant authoritative for device state and execution](0003-local-automation.md)
- [ADR-0004 — Validate changes locally and in CI](0004-change-validation.md)
- [ADR-0005 — Reach local Ollama through a private relay](0005-ollama-relay.md)
- [ADR-0006 — Run Ollama on the private GPU network by default](0006-docker-ollama.md)
- [ADR-0007 — Isolate local Wyoming speech services](0007-local-speech.md)
- [ADR-0008 — Load versioned API settings and reload safe changes explicitly](0008-configuration.md)
- [ADR-0009 — Restrict Home Assistant reads to approved lights on the local API](0009-read-only-home-access.md)
- [ADR-0010 — Separate chat, approved reads and opt-in lighting writes](0010-agent-lighting-policy.md)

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
