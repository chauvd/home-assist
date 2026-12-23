# ADR-0007: Isolate local Wyoming speech services

## Status

Accepted on 2026-12-21.

## Context

Speech recognition and synthesis need downloadable models. Household audio and generated text should stay local. Developers must still be able to run text chat without speech models or audio hardware.

## Decision

Run Faster Whisper and Piper under the optional Compose speech profile. Give each a named model volume and use a separate setup network for downloads. During ordinary operation, require cached files and connect only to an internal network shared with the API. CPU inference remains the portable default. On 2026-12-22 the operator approved optional NVIDIA acceleration for both services. A local Compose override builds separate CUDA runtimes for Faster Whisper and Piper. They share GPU resources with Ollama while retaining the same isolation, cached models and API contracts. GPU memory pressure and first-request latency can increase. Validate with synthetic inputs after switching runtimes.

The API binds separate recognition and synthesis contracts to Wyoming TCP clients. Each operation uses a fresh socket and one bounded request. The transport accepts a narrow WAV format and returns complete audio files for short utterances.

## Alternatives Considered

Loading models in the API would couple Node deployment and memory use to the speech engines. Publishing Wyoming ports would expose services that rely on a trusted network. Keeping download access enabled during use would make offline operation harder to verify.

## Consequences

Developers provision models before enabling the profile. Clients must convert compressed recordings to PCM before upload. A future streaming contract can address long utterances. See [speech setup](../deployment/README.md#speech-services).

## Security and Operational Considerations

No microphone is activated. The API holds bounded audio in memory and returns generic provider errors. Docker log collection is disabled for the speech engines. Cancellation closes the socket, although the engine may finish work already in progress. Never use a transcript as authorization for an action.

## Concurrent satellites

Phase 12 allows two simultaneous requests per provider in each API process. Keep one socket per request, route each result back to its caller and cancel sockets independently. Further simultaneous requests fail busy. This bound does not guarantee parallel inference inside a speech engine.
