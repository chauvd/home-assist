# ADR-0010: Separate chat, approved reads and opt-in lighting writes

## Status

Accepted on 2026-12-21. Extends [ADR-0009](0009-read-only-home-access.md) for the host API. Writer access remains disabled by default.

## Context

Phase 7 needs deterministic lighting controls. Model output, conversation history and reader credentials must never authorize physical actions. Home Assistant remains authoritative for device state and execution.

## Decision

Use a separate authenticated action route. A dedicated local writer key grants exactly the configured lighting operations. Each writable light must also be classified and approved for reading. Scenes have an independent allowlist and require inspectable membership consisting only of approved writable lights. Configuration changes require a process restart.

A turn handles one explicit request. Exact command phrases and structured calls use the same authorization policy. Only the fixed [Home Assistant service endpoints](https://developers.home-assistant.io/docs/api/rest/) for light on, light off and scene activation are reachable. Brightness uses light on with an integer from 1 to 255. Reject arbitrary fields, targets, groups exposing membership, service names and unsupported actions.

Keep chat history opt-in and ephemeral. The backend supplies the system prompt and role assignments. Neither model output nor stored turns enter the action parser. The API makes no claim of physical success from generated text.

## Alternatives Considered

Reusing the reader key would silently expand existing privileges. Passing model-selected service calls through to Home Assistant would grant authority beyond the registered operations. Automatic retries after connection loss could repeat a physical action.

## Consequences

Clients send an explicit writer request and inspect the outcome. The writer handles a single action at a time with a ten-second deadline. After one light command, read state immediately and poll within a bounded verification window to accommodate delayed device updates. Only an acknowledged command and matching state within the configured brightness tolerance qualify as verified. A lost acknowledgement remains uncertain even with matching state. Scene activation uses one timestamp check. Scene activation evidence does not establish the state of every member.

## Security and Operational Considerations

Only trusted local operators should hold the writer key. Audit records omit secrets, household identifiers, text and argument values. Review all linked automations and scene contents before classification. Home Assistant configuration can change between inspection and execution. Remove approval before editing a scene or reassigning an entity.

Sensitive actions remain denied even if text claims confirmation. Any future exception requires a separate policy, authenticated and authorized identity, explicit confirmation bound to the exact action, target and arguments, short expiry and single use. Recheck policy at execution. Voice recognition, a model response or an extra request field cannot confirm an action.
