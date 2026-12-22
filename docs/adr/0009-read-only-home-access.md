# ADR-0009: Restrict Home Assistant reads to approved lights on the local API

## Status

Accepted for local development on 2026-12-21. The local integration passed simulated checks. Validation against the target HAOS instance remains a deployment step.

[ADR-0010](0010-agent-lighting-policy.md) adds a separately authorized writer. These reader permissions are unchanged.

## Context

The HAOS VM operates independently. Its access token can carry considerably more authority than a client needs. The Compose API has no LAN route. Phase 6 requires authenticated reads while device commands belong to Phase 7.

## Decision

Keep the integration disabled unless the host API has an origin, two separate credential files and an explicit list of approved lighting entities. Require loopback binding. [ADR-0017](0017-trusted-home-network.md) supersedes the original HTTPS or tunnel requirement for the trusted home LAN. Preserve Compose network isolation.

Use a single local reader identity authenticated by a random bearer key. Check the light classification and exact ID on the backend. Keep the Home Assistant token private to the provider and separate from configuration management. Enable only connectivity checks and individual state reads.

Use the [REST API](https://developers.home-assistant.io/docs/api/rest/) for authoritative state. Use the [WebSocket API](https://developers.home-assistant.io/docs/api/websocket/) for authenticated ping and read-only registry lookups. Resolve entity area before device area. Share only normalized HTTP and stream types through `@home-assist/contracts`.

## Alternatives Considered

A browser holding a Home Assistant token would inherit its broad permissions. Reusing the settings operator key would grant readers configuration privileges. Enabling LAN access in Compose requires a separate networking decision. A persistent event subscription would retain unrelated household traffic for a point-in-time query.

## Consequences

Registry requests incur a short-lived connection per read. Entity, device and area registry formats may vary across Home Assistant versions. Failure to resolve a registry response fails the request. A valid unassigned area returns null. Verify against the target HAOS version before relying on area resolution.

## Security and Operational Considerations

Only trusted processes on a single-operator development host may use the key. Anyone with a copy can read the approved lights. Rotate the key and restart the API to revoke access. The local key does not establish multi-user browser sessions or grant mutation rights. Keep device control disabled until an independent policy covers each action. See the [runbook](../development/api.md).
