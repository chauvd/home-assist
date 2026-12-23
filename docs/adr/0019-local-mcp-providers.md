# ADR-0019: Prefer local providers and review discovered MCP tools

## Status

Accepted on 2026-12-22 for Phase 9.1. Extends [ADR-0016](0016-local-home-assistant-mcp.md) and [ADR-0018](0018-satellite-turns.md). Existing grants remain unchanged.

## Context

Duplicating the Home Assistant device registry would increase maintenance and introduce a second source of truth. Discovery can return new tools, changed schemas and untrusted descriptions. Model support varies by installation.

## Decision

Prefer maintained open-source providers that run in-house. After provisioning, essential functionality must work without internet connectivity, vendor accounts, subscriptions or cloud inference. Keep local authentication, per-client grants and revocation. Verify offline operation when adopting a provider. Build locally when existing options cannot meet these requirements.

Use the [official Home Assistant MCP integration](https://www.home-assistant.io/integrations/mcp_server/) as the primary server. Keep the main endpoint restricted to Device control and read-only access. Individual tool-set URLs do not inherit the read-only option. Only expose the independently approved light. Keep Home Assistant tokens on the trusted host.

Refresh the catalog for each turn. Qualify tools by provider and check a locally reviewed contract including input schema, scope, read-only hint and result validation. Exclude unknown tools. A model can only suggest a read operation. The host supplies the entity filter and independently verifies state. Never execute model text, accept model-supplied targets, or forward MCP descriptions as instructions.

### Integrated deployment

On 2026-12-22 the operator approved one Docker API for the browser and terminal with local Ollama read selection. This amends the host-only deployment in ADR-0018 and the loopback binding requirement in [ADR-0009](0009-read-only-home-access.md) only for the [household override](../../deployment/local/compose.household.yaml). The host-run deployment remains available for rollback.

The API binds to the assistant-ingress alias on the internal applications network. The only published application port belongs to the loopback web proxy. A dedicated outbound bridge on the API permits LAN access. Ollama and both speech engines stay on internal networks. The paired browser session is checked in memory. Terminal grants are verified against the existing separate registry. No browser-to-model tool-selection endpoint is needed.

The operator approved read-only model selection for the existing single dimmer. Direct commands retain their separate write grants. Revalidate the caller before and after selection. A model-assisted read cannot establish a target for a later write. Keep the typed and spoken requests on the same route.

## Alternatives Considered

The [community HA-MCP project](https://github.com/homeassistant-ai/ha-mcp) can also run locally. Its broader administration features do not justify another privileged dependency for one light. Reassess for a specific missing capability. A custom MCP server would duplicate device management. Automatically enabling every advertised operation would bypass grants.

## Consequences

New devices remain owned by Home Assistant. A new operation requires a reviewed policy, tests and a supported result contract. Only Home Assistant is connected in production. Extra providers can use the same catalog with independently configured sessions. Retain deterministic commands and verified REST writes until equivalent scoped execution is demonstrated.

## Security and Operational Considerations

The outbound bridge permits general egress. It does not enforce a destination allowlist. The application pins the configured private address and rejects redirects. Recheck the address when DHCP changes. Keep the ignored private environment file and credential files accessible only to the operator. Limit discovery and execution, never retry a physical action, and reject ambiguous results. Keep chat usable during provider outages and direct commands usable during model outages. Local HTTP on the trusted LAN retains the exposure described in [ADR-0017](0017-trusted-home-network.md).
