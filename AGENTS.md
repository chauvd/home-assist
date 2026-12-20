# AGENTS.md

## 1. Purpose and Scope

This document defines the repository-wide engineering instructions for AI coding agents and contributors working on Home Assist.

These instructions apply to the entire repository unless a more specific `AGENTS.md` exists within a child directory.

Child instructions may extend or specialize these requirements but must not weaken repository-wide security, privacy, or architectural constraints.

Home Assist is a self-hosted, local-first home automation and intelligent personal assistant platform.

The platform integrates Home Assistant, locally hosted AI models, speech processing, computer vision, and custom user-facing assistant applications.

The primary objectives are privacy, security, interoperability, maintainability, extensibility, and operational resilience.

## 2. Instruction Precedence

When performing work:

1. Follow explicit user instructions.
2. Follow applicable repository and directory-level agent instructions.
3. Follow accepted Architecture Decision Records.
4. Follow established repository conventions and implementation patterns.
5. Apply appropriate engineering judgment where requirements are unspecified.

If instructions conflict in a way that affects security, privacy, data integrity, or physical device operation, identify the conflict before proceeding.

Do not silently weaken security controls to satisfy an implementation request.

## 3. Project Context

The project is being developed initially on a Windows workstation using Docker Desktop.

The intended production environment is a dedicated Linux-based home lab.

Ollama is already installed natively on the development workstation.

The initial workstation provides:

- Microphone.
- Camera.
- Speakers.
- Display.
- Local AI inference capabilities.

The initial assistant satellite is browser-based.

Dedicated hardware satellites will be introduced later.

Home Assistant is the underlying device integration and home automation platform.

Leviton smart switches and dimmers are the initial physical device integration target.

Google Nest integration should be documented but not implemented until explicitly requested.

UniFi integration is a future capability.

## 4. Technology Standards

Use the established repository technology stack.

| Category | Standard |
|---|---|
| Monorepo | Nx |
| Package manager | pnpm |
| Language | TypeScript |
| Runtime | Node.js |
| Backend | NestJS |
| Frontend | React |
| Bundler | Vite for frontend applications |
| Routing | React Router |
| Home automation | Home Assistant Container |
| AI inference | Ollama |
| Speech recognition | Faster Whisper |
| Speech synthesis | Piper |
| Wake word | openWakeWord |
| Speech protocol | Wyoming |
| Persistence | PostgreSQL |
| Containerization | Docker |
| Deployment | Docker Compose |
| Linting | ESLint |
| Formatting | Prettier |
| Unit testing | Vitest |
| Browser E2E | Playwright |
| Infrastructure testing | Testcontainers |
| API testing | Supertest |
| HTTP mocking | Mock Service Worker |
| Observability | OpenTelemetry |

Technologies listed above may represent planned capabilities rather than installed dependencies.

Do not introduce a dependency solely because it is listed in the target architecture.

Introduce dependencies when required by an implemented capability.

### 4.1 Toolchain Compatibility

The root package manifest, workspace configuration, and lockfile are authoritative for installed toolchain versions.

The initial workspace was generated using Nx 24.1.1.

TypeScript 6.0.3 is the intended compatible baseline for that Nx release and the installed NestJS schematics.

Do not upgrade TypeScript beyond the supported peer dependency ranges.

Keep Nx packages aligned to compatible versions.

Do not perform unrelated dependency upgrades.

Do not use npm or Yarn to install workspace dependencies.

Do not create additional package manager lockfiles.

Do not bypass peer dependency checks or dependency supply-chain protections without explicit approval.

Review dependency build scripts before approving their execution.

## 5. Architectural Principles

### 5.1 Local-First Architecture

Prefer local processing and storage over external services.

Prefer local device communication protocols over vendor cloud APIs where practical.

Internet availability must not be required for essential local home automation.

Cloud-dependent integrations must be clearly identified and isolated behind provider boundaries.

Do not introduce external AI inference providers without explicit approval.

### 5.2 Home Assistant Ownership

Home Assistant is the authoritative device abstraction and home automation layer.

Home Assistant owns:

- Device discovery.
- Device integration.
- Entity state.
- Areas.
- Automations.
- Scenes.
- Device events.
- Supported device protocols.

Do not duplicate Home Assistant functionality unnecessarily.

Do not fork Home Assistant Core.

Use supported Home Assistant APIs and integrations.

The custom assistant must not become a mandatory dependency for existing Home Assistant automations.

### 5.3 Custom Assistant Ownership

The custom assistant owns:

- Conversational intelligence.
- Agent orchestration.
- Context management.
- Tool registration.
- Tool authorization.
- AI provider integration.
- Speech orchestration.
- Vision orchestration.
- Satellite communication.
- User-facing interaction.
- Assistant-specific persistence.
- Operational diagnostics.

Maintain a clear separation between conversational intelligence and physical device execution.

### 5.4 Provider Abstraction

External infrastructure and AI providers must be accessed through explicit interfaces.

Provider-specific implementation details must not leak into core domain logic.

Examples of provider abstractions include:

- Language model provider.
- Vision provider.
- Speech-to-text provider.
- Text-to-speech provider.
- Home automation provider.
- Conversation repository.
- Agent memory repository.
- Event publisher.

Do not introduce unnecessary abstractions for simple internal implementation details.

Introduce abstractions where they establish meaningful domain or infrastructure boundaries.

### 5.5 Deterministic Execution

Prefer deterministic implementations for:

- Device commands.
- Authorization.
- Validation.
- State transitions.
- Scheduling.
- Numeric calculations.
- Configuration.
- Security decisions.

Use language models where natural language understanding, conversational reasoning, or multimodal interpretation provides meaningful value.

Language models must not be the final authority for security or authorization decisions.

### 5.6 Operational Independence

Design components to fail independently where practical.

Home Assistant must remain operational when the custom assistant is unavailable.

Manual device controls must remain available when speech or AI services fail.

Do not introduce unnecessary startup dependencies between independently operating services.

Avoid cascading failures.

## 6. Repository Organization

Use the existing Nx workspace structure.

The intended organization is:

```text
apps/
  assistant-api/
  assistant-api-e2e/
  assistant-web/
  assistant-web-e2e/

libs/
  agent/
  integrations/
  media/
  shared/

infrastructure/
deployment/
docs/
scripts/
```

Keep topic guides under `docs/`, including the [library guide](docs/libs/README.md). Reserve root `libs/`, `infrastructure/` and `deployment/` for implementation files. Introduce directories and libraries incrementally.

Do not generate empty applications, libraries, or infrastructure components merely to match the target directory structure.

Prefer Nx generators when introducing new workspace projects.

Inspect existing project configuration before generating or modifying projects.

Do not assume that project names match directory names.

Use Nx project discovery commands to determine actual project names and targets.

## 7. Application Boundaries

### 7.1 Assistant API

The Assistant API is the trusted backend application.

It is responsible for application composition and orchestration.

Keep controllers, gateways, and application entry points focused on transport concerns.

Move reusable domain logic into appropriate libraries when meaningful boundaries emerge.

Do not place business logic directly inside HTTP controllers or WebSocket gateways.

Do not expose privileged infrastructure services directly to browser clients.

### 7.2 Assistant Web

The Assistant Web application is a React single-page application.

Use React Router for application navigation.

The intended user experience includes:

- Dashboard.
- Interactive assistant.
- Fullscreen satellite.
- Device management.
- Room management.
- Settings.
- Diagnostics.
- Administrative functionality.

Do not implement all planned routes before their corresponding capabilities exist.

Keep long-lived assistant sessions, media streams, and real-time connections independent of individual route component lifecycles where practical.

Do not introduce server-side rendering unless explicitly required.

### 7.3 Shared Libraries

Shared libraries must have clearly defined responsibilities.

Browser-compatible libraries must not import Node.js-only dependencies.

Shared contracts must not contain infrastructure implementations.

Do not create a general-purpose shared library that becomes an unstructured collection of unrelated utilities.

## 8. Nx Module Boundaries

Use Nx project tags and ESLint module boundary enforcement to maintain architectural separation.

Suggested tag dimensions include:

```text
platform:server
platform:browser
platform:shared

type:app
type:domain
type:feature
type:integration
type:ui
type:contract
type:util

scope:agent
scope:home-assistant
scope:ollama
scope:media
scope:shared
```

Introduce tags as projects are created.

Enforce the following principles:

- Browser projects must not import server-only projects.
- Shared projects must not depend on platform-specific projects.
- Libraries must not depend on application projects.
- Domain projects must not depend directly on infrastructure implementations.
- Infrastructure implementations may depend on domain contracts.
- Application projects compose domain and infrastructure components.
- Circular project dependencies are prohibited.
- Cross-project imports must use supported public entry points.

Do not bypass module boundary rules using relative filesystem imports.

Do not disable architectural lint rules to resolve dependency violations.

## 9. TypeScript Standards

Use strict TypeScript configuration.

Prefer:

- Explicit domain contracts.
- Discriminated unions.
- Narrowly scoped types.
- Immutable data where practical.
- Type-safe configuration.
- Exhaustive state handling.
- Named exports.
- Clear asynchronous control flow.
- Composition over unnecessary inheritance.

Avoid:

- Explicit `any` without documented justification.
- Unsafe type assertions.
- Non-null assertions used to suppress legitimate validation requirements.
- Unhandled promises.
- Implicit error swallowing.
- Unnecessary global state.
- Circular imports.
- Deep imports into private library implementation details.

Treat external data as untrusted.

Runtime validation is required at trust boundaries.

TypeScript types alone are not runtime validation.

Use the established repository validation library where one exists.

If no validation standard exists, evaluate appropriate options before introducing one.

Do not introduce multiple competing validation libraries without justification.

## 10. Backend Engineering Standards

Use NestJS dependency injection and module composition.

Keep infrastructure adapters replaceable.

Use constructor injection where appropriate.

Use explicit injection tokens for interface-based providers.

Separate transport DTOs from domain models where their responsibilities differ.

Validate incoming requests.

Use consistent error handling.

Do not expose internal exception details, stack traces, credentials, or infrastructure configuration to clients.

Apply timeouts to external service calls.

Use bounded retries only for operations that are safe to retry.

Do not retry physical device commands blindly.

Use cancellation mechanisms for long-running or streaming operations.

Avoid unbounded concurrency.

Ensure long-lived connections and background tasks support graceful shutdown.

Use structured logging.

Do not log secrets, raw authentication tokens, or sensitive household media.

## 11. Frontend Engineering Standards

Use functional React components and hooks.

Keep components focused on a clearly defined responsibility.

Separate presentation, application state, and infrastructure communication where appropriate.

Prefer reusable components when genuine reuse exists.

Avoid premature component abstractions.

Use semantic HTML and accessible interaction patterns.

Support keyboard navigation.

Provide clear visual indicators for:

- Microphone activation.
- Camera activation.
- Listening state.
- Processing state.
- Speaking state.
- Connection state.
- Errors.
- Device command results.

Media capture must be explicit and visible to the user.

Do not activate the microphone or camera silently.

Release media tracks when they are no longer required.

Handle permission denial gracefully.

Do not store privileged backend credentials in browser storage.

Do not treat frontend route guards as an authorization boundary.

All privileged operations must be authorized by the backend.

## 12. API and Contract Standards

Define explicit contracts for application communication.

Use shared, browser-compatible contracts where appropriate.

Validate all inbound data.

Use consistent error response structures.

Maintain clear separation between public application contracts and provider-specific responses.

Avoid exposing raw Home Assistant or Ollama responses directly as public application contracts.

Design streaming interfaces to support:

- Cancellation.
- Connection loss.
- Reconnection.
- Error propagation.
- Backpressure or bounded buffering.
- Session lifecycle management.

Version externally consumed contracts when breaking changes become necessary.

Do not introduce premature API versioning complexity for internal interfaces.

## 13. Agent Architecture

The conversational agent must use explicitly registered tools.

Tools must have:

- A stable identifier.
- A clear description.
- A validated input schema.
- A defined output contract.
- An authorization policy.
- Appropriate execution timeouts.
- Defined error behaviour.
- Audit requirements where applicable.

The intended execution sequence is:

```text
User input
    ↓
Intent resolution
    ↓
Tool selection
    ↓
Argument validation
    ↓
Authorization policy
    ↓
Confirmation when required
    ↓
Tool execution
    ↓
Result verification
    ↓
Response generation
```

Language model output must be treated as untrusted input.

Never execute model-generated code, shell commands, arbitrary URLs, or unrestricted service calls.

Do not allow model-generated instructions to modify tool authorization policies.

Do not allow model-generated entity identifiers to bypass entity allowlists.

Apply limits to tool invocation counts, execution duration, and recursive agent interactions.

Prevent uncontrolled agent loops.

Distinguish between requested, executed, and verified actions.

The assistant must not claim that a physical action succeeded unless execution results support that claim.

## 14. Physical Device Safety

Home Assist may interact with devices that affect physical household conditions.

Apply deny-by-default authorization for sensitive or unrecognized actions.

Initial permitted device domains should be limited to explicitly approved lighting entities.

Suggested action policies:

| Action | Default policy |
|---|---|
| Read approved light state | Allow |
| Turn approved lights on or off | Allow |
| Adjust approved light brightness | Allow |
| Activate approved scenes | Allow |
| Read thermostat state | Allow when configured |
| Adjust thermostat | Restricted by configured limits |
| Access camera streams | Require explicit authorization |
| Capture camera images | Require explicit user intent |
| Unlock exterior doors | Deny until secure authorization is implemented |
| Disarm security systems | Deny until secure authorization is implemented |
| Disable security cameras | Deny |
| Modify network firewall rules | Deny |
| Execute shell commands | Deny |
| Modify agent security policies | Deny through conversational tools |

Do not infer authorization from voice recognition alone.

Do not assume a device is safe to operate based solely on its Home Assistant entity domain.

Some switches may control heaters, pumps, appliances, or other sensitive equipment.

Require explicit device classification before granting automated control.

Do not implement autonomous security-sensitive physical actions without explicit approval.

## 15. Home Assistant Integration

Use supported Home Assistant REST and WebSocket APIs.

Keep Home Assistant credentials on trusted backend services.

The Home Assistant integration should support incremental implementation of:

- Connectivity and health checks.
- Entity discovery.
- Entity state retrieval.
- Area resolution.
- State subscriptions.
- Approved service execution.
- Scene activation.
- Conversation processing.

Prefer Home Assistant's deterministic conversation handling where it satisfies the requested behaviour.

Do not expose arbitrary Home Assistant service execution to language models.

Use explicitly approved service and entity combinations.

Treat Home Assistant integration credentials as privileged secrets.

Do not assume that Home Assistant access tokens provide fine-grained entity-level permissions.

Enforce application-level authorization independently.

## 16. Ollama Integration

During local development, Ollama runs natively on the Windows host.

Containerized services may access Ollama through:

```text
http://host.docker.internal:11434
```

Host-based applications may use:

```text
http://localhost:11434
```

All provider addresses and model identifiers must be configurable.

Do not hardcode a specific language model or vision model.

Support provider capability differences.

Do not assume every model supports:

- Structured output.
- Tool calling.
- Vision.
- Streaming.
- Equivalent context lengths.

Validate model responses before consuming them.

Handle unavailable models and inference failures gracefully.

Do not automatically download large models without explicit configuration or user approval.

Do not expose the Ollama API publicly.

Do not introduce cloud inference as an automatic fallback.

## 17. Voice and Media Processing

Use established open-source speech processing services.

Prefer the Wyoming Protocol where appropriate for interoperability.

The initial interaction model is push-to-talk.

Wake word detection is a subsequent capability.

Do not implement continuous microphone streaming by default.

Do not implement continuous audio or video recording by default.

Media processing must support explicit user activation and cancellation.

Use bounded audio and image payload sizes.

Validate media formats.

Handle unsupported formats gracefully.

Avoid persisting raw media unless explicitly required and authorized.

Do not transmit household audio or video to external services without explicit approval.

Browser-based microphone and camera access must use supported secure contexts.

Remote production clients must use appropriate HTTPS configuration.

## 18. Data and Persistence

PostgreSQL is the intended application persistence provider.

Introduce persistence when a capability requires it.

Do not introduce additional databases without a demonstrated requirement.

Home Assistant remains authoritative for device state.

Do not duplicate the Home Assistant device database.

Assistant persistence may include:

- Conversations.
- User preferences.
- Satellite registrations.
- Assistant configuration.
- Authorized entity mappings.
- Audit events.
- Explicitly retained memory.

Use versioned database migrations.

Do not automatically perform destructive schema changes.

Do not store credentials in ordinary application records without an appropriate secret protection mechanism.

Apply data minimization and configurable retention.

Do not persist sensitive media or full conversational history by default without an established retention policy.

Use synthetic or anonymized data in automated tests.

## 19. Configuration and Secrets

Externalize environment-specific configuration.

Use typed and validated configuration.

Fail clearly when required configuration is missing.

Provide documented defaults for non-sensitive configuration.

Maintain `.env.example` with placeholders and explanatory comments.

Never commit:

- Actual `.env` files containing secrets.
- Home Assistant access tokens.
- OAuth client secrets.
- Database credentials.
- Private keys.
- Certificates containing private material.
- Personal household configuration.
- Camera credentials.
- Raw household audio or video.
- Generated Home Assistant authentication or runtime storage.

Keep version-controlled Home Assistant configuration separate from generated runtime state where practical.

Do not read, display, or copy existing secrets unless required for the explicitly requested task.

Do not place secrets in command-line arguments, logs, test fixtures, or generated documentation.

## 20. Docker and Deployment Standards

Docker Compose is the initial orchestration platform.

Support Windows-based local development and Linux-based home lab deployment.

Do not assume Windows-specific paths exist inside containers.

Use portable relative paths and named volumes where appropriate.

Use separate environment-specific overrides when deployment requirements differ.

Do not publish internal service ports unnecessarily.

Use Docker service discovery for container-to-container communication.

Prefer non-root container users where supported.

Avoid privileged containers.

Do not mount the Docker socket into application containers.

Use health checks where meaningful.

Use restart policies appropriate to the deployment environment.

Use persistent volumes for stateful services.

Pin production container versions or image digests.

Do not use floating production image tags without explicit justification.

Do not automatically delete volumes or persistent application data.

Do not execute destructive Docker commands without explicit approval.

Document limitations associated with Docker Desktop networking, particularly multicast, mDNS, IPv6, Matter, and local device discovery.

Do not introduce Kubernetes unless explicitly requested.

## 21. Network Security

The future home lab is expected to use segmented networks.

Potential network segments include:

- Management.
- Trusted clients.
- Servers.
- IoT.
- Security devices.
- Guests.

Do not assume unrestricted communication between these networks.

Document required service connectivity.

Prefer narrowly scoped network access.

Do not expose Home Assistant, Ollama, PostgreSQL, MQTT, or speech processing services directly to the public internet.

Do not implement automatic router port forwarding or UPnP configuration.

Use appropriate authentication and transport security for remote clients.

Network discovery requirements must be considered separately from general application connectivity.

## 22. Testing Standards

Use Vitest as the default unit and integration test runner.

Use Playwright for browser end-to-end testing.

Use Supertest for HTTP application testing.

Use Testcontainers for infrastructure integration testing where appropriate.

Use React Testing Library for frontend component testing.

Use Mock Service Worker or appropriate provider mocks for external HTTP interactions.

### 22.1 Unit Tests

Unit tests must be deterministic.

Unit tests must not require:

- Running Home Assistant.
- Running Ollama.
- Physical IoT devices.
- External cloud services.
- Real microphone or camera hardware.
- A live PostgreSQL instance.

Mock provider interfaces at appropriate boundaries.

Test failure paths in addition to successful execution.

### 22.2 Integration Tests

Integration tests may use isolated infrastructure containers.

Use disposable test data.

Do not connect integration tests to production databases or household devices.

Ensure resources are cleaned up after execution.

### 22.3 Browser Tests

Use Playwright for complete user workflows.

Use simulated microphone and camera inputs where appropriate.

Test media permission denial and connection failures.

Do not require real physical media devices in standard CI pipelines.

### 22.4 AI Evaluations

Keep live model evaluations separate from deterministic unit tests.

Evaluate structured outputs, tool selection, policy compliance, and failure handling.

Do not require exact natural language response matching unless the response is intentionally deterministic.

AI evaluation suites must not execute real physical device actions.

### 22.5 Hardware Tests

Hardware tests are explicitly opt-in.

Hardware tests must identify the intended device and permitted operation.

Never execute hardware tests automatically as part of normal build, lint, test, or CI workflows.

Never test against security-sensitive devices without explicit approval.

### 22.6 Coverage

Use coverage to identify untested behaviour rather than treating coverage percentage as the sole measure of quality.

Prioritize coverage for:

- Authorization policies.
- Tool argument validation.
- Physical device execution.
- Error handling.
- State transitions.
- Provider adapters.
- Security-sensitive functionality.

Do not introduce meaningless tests solely to increase coverage.

## 23. Code Quality

Use ESLint and Prettier.

Preserve established formatting conventions.

Enable appropriate TypeScript-aware linting rules.

Do not disable lint rules globally to accommodate individual implementation issues.

Do not suppress TypeScript errors without documented justification.

Do not leave unrelated formatting changes in feature implementations.

Do not commit generated build output unless the repository explicitly requires it.

Prefer readable, maintainable implementations over unnecessarily clever solutions.

Avoid premature optimization.

Avoid unnecessary dependencies.

## 24. Observability

Use structured logs and appropriate diagnostic context.

OpenTelemetry is the intended observability standard.

Introduce instrumentation incrementally.

Capture meaningful operational information, including:

- Request duration.
- Provider availability.
- Inference duration.
- Speech processing duration.
- Tool execution duration.
- Tool execution outcomes.
- Connection failures.
- Resource utilization where appropriate.

Use correlation identifiers across application and provider boundaries.

Do not include secrets or sensitive household content in telemetry.

Do not send telemetry to external providers without explicit approval.

Distinguish operational logs from security audit records.

## 25. Documentation Standards

Maintain documentation alongside implementation.

Update relevant documentation when behaviour, configuration, interfaces, or deployment requirements change.

Document:

- Public interfaces.
- Configuration requirements.
- Operational limitations.
- Integration dependencies.
- Security considerations.
- Failure behaviour.
- Development workflows.

Use the [ADR template](docs/adr/README.md#template) for significant decisions under `docs/adr/`.

Keep the [project overview](README.md) focused on architecture and goals. Maintain setup and validation commands in the [development guide](docs/development/README.md), service configuration in the [infrastructure guide](docs/infrastructure/README.md), and deployment procedures in the [deployment guide](docs/deployment/README.md). Link to the [roadmap](docs/development/ROADMAP.md) for progress and sequencing instead of duplicating phase tables.

Do not document planned capabilities as implemented.

Clearly distinguish proposed, accepted, implemented, deprecated, and superseded decisions.

Do not invent implementation details or validation results.

## 26. Git and Change Management

Inspect repository status before modifying files.

Preserve existing user changes.

Do not overwrite unrelated modifications.

Do not revert user changes unless explicitly requested.

Keep changes focused on the requested capability.

Avoid unrelated refactoring.

Use Conventional Commits when creating commit messages.

Examples:

```text
feat(agent): introduce tool registry
feat(integrations): add home assistant connectivity
fix(web): release microphone tracks on cancellation
test(api): validate device authorization policies
docs(architecture): document satellite communication
chore(deps): align workspace dependencies
```

Do not create commits unless requested.

Do not push changes to remote repositories unless requested.

Do not force-push, rewrite history, or perform destructive Git operations without explicit approval.

## 27. AI Agent Working Procedure

Treat [the implementation roadmap](docs/development/ROADMAP.md) as the authoritative record of priorities, dependencies, acceptance criteria, and progress. Follow its [maintenance rules](docs/development/ROADMAP.md#32-roadmap-maintenance).

Before implementing a task:

1. Inspect the relevant repository structure.
2. Read applicable `AGENTS.md` files.
3. Review relevant architecture documentation and ADRs.
4. Inspect existing implementation patterns.
5. Identify affected Nx projects.
6. Determine relevant security and operational constraints.
7. Establish an implementation approach appropriate to the task.
8. Review the roadmap's current focus and relevant phases. Identify the affected tasks, prerequisites, and acceptance criteria before making changes.

During implementation:

- Prefer small, focused changes.
- Reuse established patterns.
- Preserve existing functionality.
- Add appropriate tests.
- Maintain architectural boundaries.
- Update relevant documentation.
- Maintain the roadmap as part of each relevant change. Record new dependencies, blockers, deferred work, architectural decisions, and approved changes to acceptance criteria. Obtain explicit approval before materially changing scope, architecture, security, infrastructure, or priorities.
- Avoid speculative features.
- Avoid unrelated dependency changes.
- Do not introduce placeholder implementations that appear operational.

After implementation:

- Review the resulting changes.
- Execute relevant validation commands.
- Record actual validation results and outstanding checks in the affected roadmap phase. Check off only verified tasks. Use `In Review` for implemented work awaiting validation or review. Mark a phase `Complete` only after verifying all acceptance criteria.
- Reconcile the phase details with Current Focus, Milestone Overview, and Phase Overview. Update the Last reviewed date when revising the roadmap and preserve completed phases.
- Report actual validation results.
- Identify unresolved issues.
- Identify assumptions and architectural decisions.
- Identify required manual configuration or deployment steps.
- Distinguish completed work from proposed follow-up work.

Do not claim that tests passed unless they were executed successfully.

Do not claim that a service is operational unless it was verified.

Do not claim that physical device integration succeeded without appropriate verification.

## 28. Validation Commands

Use `pnpm nx show projects` and `pnpm nx show project <project-name>` to verify available targets. Follow the [workspace validation instructions](docs/development/README.md#validation) for applicable checks, including API typechecking and isolated Vitest execution.

Review test setup and teardown before running E2E targets. Do not run suites that could terminate unrelated processes. Report checks skipped and explain why.
