# ADR-0012: Make the voice satellite independent of the browser

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

A speaker needs to work without a display. A tablet may also offer chat.

## Decision

Plan a dedicated workstation client for audio capture, playback, local wake detection and mute. Keep orchestration and privileged tools in the API. Assistant Web remains an optional client under [ADR-0002](0002-application-boundaries.md).

## Alternatives Considered

A browser-only client depends on page lifecycle and media permissions. Bundling inference into every speaker increases device requirements.

## Consequences

Prototype native audio before choosing a runtime. Test Windows first, then a dedicated device. UI availability never gates voice operation.

## Security and Operational Considerations

Authenticate each satellite and scope its access independently of voice recognition. Require protected transport before remote use. Browser chat and diagnostics receive no household credentials.
