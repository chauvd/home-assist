# ADR-0016: Connect the custom agent to local Home Assistant through MCP

## Status

Accepted for the isolated [Phase 8.2](../development/ROADMAP.md#phase-82--local-home-assistant-mcp-integration-and-tool-discovery) verification on 2026-12-22. [ADR-0018](0018-satellite-turns.md) records subsequent approval for host workstation grants in Phase 8.3.

## Context

The headless satellite needs to ask the custom agent about local devices. Home Assistant owns device state. The Compose API is isolated from the LAN and the workstation identity has no household permissions under [ADR-0015](0015-client-provisioning.md).

## Decision

The operator approved the direct home LAN route in [ADR-0017](0017-trusted-home-network.md) and a temporary single-light verification grant. Permanent satellite privileges and live MCP writes remain outside that approval.

Place the MCP client behind the Assistant API. The satellite sends its request using its own identity. The agent validates the requested operation, checks the caller's grant and target, and invokes a reviewed tool through the provider. Return only normalized state or a clear failure to the satellite.

Start with the [Home Assistant MCP server](https://www.home-assistant.io/integrations/mcp_server/) main endpoint configured for read-only Device control. Verify the installed version and actual response scope. Reject tools that could expose unrelated household data. Discovery alone grants no authority. The verified Core 2026.12.3 mapping requires both domain and exact ID filters, one exposed light, one result and an independent REST name and state match. Reject ambiguous responses. See the [live check](../development/mcp.md#12-run-a-single-authorized-live-read).

## Alternatives Considered

Direct satellite access would distribute privileged credentials. Keeping only the existing REST adapter would cover lighting but leave MCP discovery untested. Retain REST and WebSocket support for deterministic execution and independent verification.

## Consequences

Phase 8.2 proves an agent-mediated read before Phase 9 exercises the same path by voice. MCP downtime must leave general conversation and manual controls available. Disabling the provider must remove its tools without changing other grants.

## Security and Operational Considerations

Preserve [ADR-0009](0009-read-only-home-access.md) and [ADR-0010](0010-agent-lighting-policy.md). Review a narrowly scoped, authenticated route to the local VM before deployment. Keep server addresses and credentials outside model control. Deny browser household access and require separate opt-in read and write grants. Evaluate MCP writes only in simulation until separately approved. Never retry a command with an uncertain outcome.
