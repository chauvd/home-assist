# ADR-0006: Run Ollama on the private GPU network by default

## Status

Accepted on 2026-12-21. Supersedes [ADR-0005](0005-ollama-relay.md).

## Context

Docker Desktop's WSL2 engine can access the workstation's NVIDIA GPU. Managing inference in Compose simplifies developer startup and keeps model storage independent of the Windows installation.

## Decision

Use a pinned Ollama image with GPU access, an internal network shared only with the API and a named model volume. The API connects directly to `http://ollama:11434`.

## Alternatives Considered

Native-only inference requires the relay and a separate process on every workstation. A writable bind mount to the native model directory would let concurrent servers modify one store and tie deployment to a host path.

## Consequences

Docker requires compatible NVIDIA hardware and drivers. Each model store consumes separate disk space. Importing is explicit and one-way. See [developer operations](../deployment/README.md#ollama-runtime) for import and verification.

## Security and Operational Considerations

The GPU service has cloud features disabled and no published port or outbound network. The API can reach the full private Ollama interface. Its adapter limits calls to model inspection and text chat. Keep other workloads off this network. The offline importer mounts only the native models directory read-only and verifies files before publishing them. Native credentials are excluded.
