# ADR-0016: Connect the custom agent to local Home Assistant through MCP

## Status

Proposed on 2026-12-21 for [Phase 8.2](../development/ROADMAP.md#phase-82--local-home-assistant-mcp-integration-and-tool-discovery). The roadmap approves planning. Network access, new privileges and physical tests require separate approval.

## Context

The headless satellite needs to ask the custom agent about local devices. Home Assistant owns device state. The Compose API is isolated from the LAN and the workstation identity has no household permissions under [ADR-0015](0015-client-provisioning.md).

## Decision

Place the MCP client behind the Assistant API. The satellite sends its request using its own identity. The agent validates the requested operation, checks the caller's grant and target, and invokes a reviewed tool through the provider. Return only normalized state or a clear failure to the satellite.

Start with the [Home Assistant MCP server](https://www.home-assistant.io/integrations/mcp_server/) main endpoint configured for read-only Device control. Verify the installed version and actual response scope. Reject tools that could expose unrelated household data. Discovery alone grants no authority.

## Alternatives Considered

Direct satellite access would distribute privileged credentials. Keeping only the existing REST adapter would cover lighting but leave MCP discovery untested. Retain REST and WebSocket support for deterministic execution and independent verification.

## Consequences

Phase 8.2 proves an agent-mediated read before Phase 9 exercises the same path by voice. MCP downtime must leave general conversation and manual controls available. Disabling the provider must remove its tools without changing other grants.

## Security and Operational Considerations

Preserve [ADR-0009](0009-read-only-home-access.md) and [ADR-0010](0010-agent-lighting-policy.md). Review a narrowly scoped, authenticated route to the local VM before deployment. Keep server addresses and credentials outside model control. Deny browser household access and require separate opt-in read and write grants. Evaluate MCP writes only in simulation until separately approved. Never retry a command with an uncertain outcome.
