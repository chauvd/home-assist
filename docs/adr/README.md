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

## Assistant and satellite decisions

- [ADR-0011 — Keep the assistant independent of Home Assistant](0011-assistant-independence.md)
- [ADR-0012 — Make the voice satellite independent of the browser](0012-headless-satellite.md)
- [ADR-0013 — Keep audio local and make retention opt-in](0013-audio-privacy.md)
- [ADR-0014 — Separate model development from household operation](0014-model-lifecycle.md)
- [ADR-0015 — Client identity, authentication and credential provisioning](0015-client-provisioning.md)
- [ADR-0016 — Connect the custom agent to local Home Assistant through MCP (isolated verification)](0016-local-home-assistant-mcp.md)
- [ADR-0017 — Allow direct HTTP to Home Assistant on the trusted home LAN](0017-trusted-home-network.md)
- [ADR-0018 — Share satellite turns and authorize workstation household access](0018-satellite-turns.md)
- [ADR-0019 - Prefer local providers and review discovered MCP tools](0019-local-mcp-providers.md)
- [ADR-0020 - Isolate assistant persistence in PostgreSQL](0020-assistant-persistence.md)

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
