# ADR-0013: Keep audio local and make retention opt-in

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

Hands-free use requires temporary microphone access. Training examples require separate permission.

## Decision

Start with push-to-talk. Require a speech-enabled pairing and browser microphone permission for local wake detection. Limit pre-roll to volatile memory and send only activated utterances to the local API. Discard audio after processing. Require separate choices for recording, transcript history and training.

### Foreground browser implementation

On 2026-12-22 the operator chose a visible Hey Jarvis prompt and subsequently replaced the Talk bypass with a Stop listening / Resume listening toggle. Text chat remains available when voice is off. The operator approved automatic startup on visible Assistant and Satellite pages, including reloads, for speech-enabled pairings with microphone permission. Show microphone status on the input icon with static indicators, a tooltip and an accessible description. Keep wake instructions below chat. The listening toggle replaces the separate mute control and retains the existing mute preference across reloads. Stop listening, visibility loss and page exit release capture. The header speaker toggle controls all app audio independently of microphone capture. When muted, the visual activation indicator replaces the wake chime. Browser suspension makes unattended operation unsuitable. Dedicated hardware remains Phase 11 work.

The openWakeWord pipeline runs locally on 80 ms frames using ONNX Runtime Web. Only bounded recent features and a limited frame queue remain in memory during idle detection. Clear features on activation. Exclude idle and cue frames from the utterance. Keep up to 320 ms of volatile post-cue onset audio, require sustained input and discard silence timeouts. Use the existing speech endpoint and grants. Do not archive audio or send background samples to the server. See [model provisioning and license](../deployment/README.md#browser-wake-models).

## Text retention amendment

On 2026-12-23 the operator enabled authenticated text history and explicitly saved notes by default under [ADR-0020](0020-assistant-persistence.md). This includes the text of submitted voice commands. It does not authorize audio retention, dataset exports or training.

## Alternatives Considered

Always-on server streaming expands exposure. Automatically archiving conversations makes ordinary use a data collection mechanism.

## Consequences

Use synthetic fixtures by default. Provide review, correction, export, expiry and deletion for intentionally retained samples.

## Security and Operational Considerations

Indicate active capture, release devices on mute and clear pending buffers. Keep media out of logs, telemetry and source control. Restrict retained samples and backups to authorized users.

### Saved voice exchanges (2026-12-24)

The operator approved default audio retention for signed-in browser history. This supersedes the earlier no-archive rule only for completed exchanges. Preserve the original post-cue WAV submitted for transcription (16 kHz mono PCM, up to 30 seconds). Never archive wake monitoring, the cue, abandoned clips or standalone reaction audio. A visible notice accompanies listening. The browser releases its buffers after sending. Owner review, deletion and expiry follow [ADR-0020](0020-assistant-persistence.md). A rating is a user signal, not verified execution or permission for training. No automatic export, retraining or external processing.
