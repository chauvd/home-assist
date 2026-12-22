# ADR-0017: Allow direct HTTP to Home Assistant on the trusted home LAN

## Status

Accepted on 2026-12-22. Supersedes the backend transport requirement in [ADR-0009](0009-read-only-home-access.md) for the trusted home network.

## Context

The operator accepts unencrypted communication inside the home network. Requiring an SSH server on HAOS added an administrative service and blocked the local MCP evaluation.

## Decision

Allow the host-run backend to use an explicitly configured HTTP origin for Home Assistant REST, WebSocket and MCP. Accept loopback, RFC 1918 IPv4 addresses and single-label `.local` names resolved to private IPv4. Connect to the validated numeric address. Keep the main MCP path fixed at `/api/mcp`. Existing HTTPS and WSS connections retain certificate validation.

## Alternatives Considered

HTTPS with a trusted certificate and a secured tunnel remain options. Optional Phase 17.1 covers encrypted Home Assistant transport and migration.

## Consequences

No SSH setup is required. Name-based virtual hosts may reject numeric requests. Use the direct Home Assistant port. The host API remains bound to loopback and Compose remains isolated. Browser, satellite and remote access policies are unchanged.

## Security and Operational Considerations

HTTP exposes bearer credentials and household data to interception or tampering. A private address does not authenticate a server. Use only a trusted home LAN, keep tokens in private backend files and revoke any suspected exposed token. Never use this exception on public, guest or untrusted networks. Retain separate grants, entity allowlists and write restrictions.
