# ADR-0012: Make the voice satellite independent of the browser

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

A speaker needs to work without a display. A tablet may also offer chat.

## Decision

Plan a dedicated workstation client for audio capture, playback, local wake detection and mute. Keep orchestration and privileged tools in the API. Assistant Web remains an optional client under [ADR-0002](0002-application-boundaries.md).

## Alternatives Considered

A browser-only client depends on page lifecycle and media permissions. Bundling inference into every speaker increases device requirements.

## Docker deployment decision

On 2026-12-23 the operator selected the Docker-served foreground browser as the deployment target for Phase 11. Skip dedicated OS selection, native adapters, unattended packaging and physical audio qualification until hardware is selected. The browser remains the audio endpoint. Keep the API on loopback.

## Consequences

On 2026-12-22 the operator chose a browser-first Phase 9. Use the paired React client for push-to-talk on the workstation. Keep capture and playback in the client and authorization in the backend. The browser is required for this initial voice experience. Defer headless runtime, native audio adapters and packaging to Phase 11. Raspberry Pi is a candidate and may need a custom implementation. Keep the terminal and service contracts independent of the browser.

## Security and Operational Considerations

For the browser prototype, capture one utterance with MediaRecorder and convert to mono 16 kHz PCM WAV in memory. Send it to the same-origin Compose speech API. After explicit activation, detect a pause locally and automatically submit the transcript through the same routing as typed input. Cancelled and timed-out recordings are discarded. Voice-enabled sessions default to spoken replies with a browser-local opt-out. Send replies shorter than 250 characters directly to Piper and summarize longer replies using local text-only inference. Summary text goes only to synthesis and cannot select tools or replace the chat response. Keep Wyoming internal.

Authenticate each satellite and scope its access independently of voice recognition. Require protected transport before remote use. Browser chat and diagnostics receive no household credentials.
