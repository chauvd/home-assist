# ADR-0008: Load versioned API settings and reload safe changes explicitly

## Status

Accepted on 2026-12-21.

## Context

Compose selects services and injects environment variables. The NestJS API reads its listener, Ollama and Wyoming settings at startup in separate places. Compose also supplies defaults that duplicate API defaults. Adding Home Assistant connections and authorization in Phase 6 makes it important to know which values are active and what it takes to change them.

## Decision

Keep deployment inputs, backend secrets and editable API settings separate. Give the API one versioned JSON document for operational tuning. Start with the two existing provider timeouts. Use one strict schema for startup, offline validation and explicit reload. Inject typed, immutable settings through NestJS. Keep the first implementation inside the API until another project needs the same loader.

Use the existing TypeScript toolchain for a strict two-field parser and generate the editor schema from shared bounds and defaults. Authorize a single local operator using a separate key file on a dedicated loopback listener. Require the reviewed revision and file digest to reload. Keep platform refresh independent. The [configuration guide](../infrastructure/configuration.md) defines ownership, migration and failure behavior.

## Alternatives Considered

- Environment variables alone keep deployment simple but require process replacement to apply changes and make a consistent dry run harder.
- A single platform file would require Compose, PowerShell and the API to agree on parsing, secret handling and lifecycle before the API can even start.
- Automatic file watching can activate an unintended edit. Explicit reload lets an operator review the change first.
- Database-backed settings would add a startup dependency before multi-user editing or durable revision history is needed.

## Consequences

Operators get a reviewable file and predictable restart boundaries. JSON trades comments for straightforward parsing and editor support. Keep explanations in the schema and example guide. The API must manage revision consistency and test changes during active requests. Rollback requires retaining the previous valid file locally.

## Security and Operational Considerations

Only trusted operators may write settings. Mount the settings directory read-only in the API. Exclude it from Git and image build contexts. Keep credentials, authorization rules and entity approvals outside the reloadable document. Preserve the private service boundaries in [ADR-0006](0006-docker-ollama.md) and [ADR-0007](0007-local-speech.md). Reload must never initiate downloads, control devices or restart Home Assistant.
