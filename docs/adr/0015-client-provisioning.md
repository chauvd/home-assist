# ADR-0015: Client identity, authentication and credential provisioning

## Status

Accepted on 2026-12-21. [Phase 8.1](../development/ROADMAP.md#phase-81--client-authentication-and-automated-provisioning) tracks implementation.

## Context

A workstation satellite needs a credential before the voice pipeline can use protected API operations. Startup must be repeatable without operator-supplied secrets. The browser and the Home Assistant integration have separate trust boundaries.

## Decision

[ADR-0018](0018-satellite-turns.md) extends this policy for a separately provisioned host workstation with opt-in household scopes and independent paired browser permissions for light reads, power and brightness. The original Compose defaults remain in effect.

Provision a single workstation identity first. Run a network-isolated, non-root Compose job before API startup. Generate a 256-bit random bearer key and store it in a private Docker volume. Mount only the versioned hash registry into the API, read-only. Read the current grant on each authenticated request. Limit grants to identity, diagnostics, chat and speech. Keep household authorization under [ADR-0010](0010-agent-lighting-policy.md).

Use explicit operator commands for revocation and rotation. Preserve revocation across normal startup. Rotation issues a new key and explicitly restores access. Never automatically repair inconsistent files. Deliver workstation keys through an explicit Windows setup step with user-only file permissions. A trusted local operator generates a 128-bit browser ticket valid for five minutes. Store only its digest as a single-use file. Limit in-memory browser sessions to 32, expiring after eight hours or API restart. Require same-origin loopback requests. Browser sessions default to chat and diagnostics. On 2026-12-22 the operator approved optional local speech recognition and synthesis at pairing. Store that choice on the server for the lifetime of the session. Recheck it on both speech endpoints. The grant changes no household permissions. Do not put satellite credentials in a browser.

## Alternatives Considered

A shared static key would couple unrelated clients. Supplying secrets through Compose environment variables would expose them to process inspection. PostgreSQL is unnecessary for the first identity.

## Consequences

Each file is replaced atomically. The pair spans two volumes, so an interrupted update can require manual recovery. Startup depends on provisioning for the API. Home Assistant remains independent. Multiple devices need separate storage and enrollment before Phase 12.

## Security and Operational Considerations

Docker administrators and host administrators are trusted. Restrict Docker access and protect both volumes and backups. A hash cannot recover a missing key. Restoring an old registry can reverse revocation, so reconcile current access decisions before resuming service. Use encrypted authenticated transport before deployment beyond the workstation. See [operator procedures](../deployment/README.md#workstation-identity).

## Home Assistant identity extension

Accepted on 2026-12-23. In integrated deployments with [satellite assignments](../development/satellite.md#browser-sign-in), replace workstation pairing with the [Home Assistant authorization flow](https://contributors.home-assistant.io/core/internals/auth-api/). Standalone provisioning remains available only when this mode is disabled.

Use authorization codes with S256 PKCE and a state cookie. The API holds tokens in memory and issues an opaque HttpOnly browser session lasting up to eight hours or until restart. Logout requests remote revocation. Docker terminals use dedicated long-lived Home Assistant tokens pinned by SHA-256 fingerprint. Verify the current Home Assistant user and local assignment on each protected request. Deny access when verification fails. A profile selector only disambiguates assignments owned by the signed-in user. Separate browser profiles isolate sessions.
