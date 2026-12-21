# ADR-0005: Reach local Ollama through a private relay

## Status

Superseded on 2026-12-21 by [ADR-0006](0006-docker-ollama.md). This record describes the retired deployment.

## Context

Ollama runs on the Windows workstation for GPU access. The internal API network could not resolve the Docker Desktop host. A container with outbound access reached the host's loopback listener.

## Decision

Keep the API on internal networks. Connect it to a dedicated Node relay through the internal inference network. The relay has a separate outbound bridge and a fixed upstream host. It accepts only model inspection and single-turn chat for the configured model. The API injects a language model provider and owns the public request and response formats.

## Alternatives Considered

Giving the API a general outbound bridge would expand its access beyond inference. Publishing the native listener on the LAN would make it reachable by other machines. Host-based development can already reach loopback directly.

## Consequences

The relay is an additional process to maintain. Model changes require updating both containers. Failure of the relay leaves the application and Home Assistant available. Future tool execution and vision need separate contracts and review.

## Security and Operational Considerations

Keep Ollama bound to loopback and publish no relay port. The relay rebuilds the request body, drops incoming headers and refuses redirects. Only the relay joins both inference and host-access networks. Docker Desktop can still allow other outbound-enabled containers to reach native host services. Treat the workstation and local Docker workloads as trusted. See the [inference guide](../infrastructure/README.md#ollama).
