# ADR-0013: Keep audio local and make retention opt-in

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

Hands-free use requires temporary microphone access. Training examples require separate permission.

## Decision

Start with push-to-talk. Enable local wake detection only by explicit opt-in. Limit pre-roll to volatile memory and send only activated utterances to the local API. Discard audio after processing. Require separate choices for recording, transcript history and training.

## Alternatives Considered

Always-on server streaming expands exposure. Automatically archiving conversations makes ordinary use a data collection mechanism.

## Consequences

Use synthetic fixtures by default. Provide review, correction, export, expiry and deletion for intentionally retained samples.

## Security and Operational Considerations

Indicate active capture, release devices on mute and clear pending buffers. Keep media out of logs, telemetry and source control. Restrict retained samples and backups to authorized users.
