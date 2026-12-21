# Home Assist — Implementation Roadmap

## 1. Purpose

This document defines the phased implementation plan for Home Assist, from initial local development through deployment to dedicated home lab infrastructure.

It is the authoritative source for:

- Implementation priorities.
- Development phases.
- Feature dependencies.
- Deliverables.
- Acceptance criteria.
- Implementation progress.
- Technical blockers.
- Outstanding architectural decisions.
- Deferred capabilities.

The roadmap is a living document and must be maintained alongside implementation.

Refer to the [root README](../../README.md) for the project overview and [AGENTS.md](../../AGENTS.md) for repository-wide engineering instructions.

## 2. Development Objectives

The initial development effort focuses on establishing a functional, secure, local-first home assistant capable of interacting with household devices through natural language.

The platform will initially operate on a Windows development workstation using Docker Desktop with GPU-enabled Ollama.

The workstation will also act as the initial assistant satellite, providing microphone, camera, speaker, and display capabilities.

The architecture must support eventual migration to dedicated Linux-based home lab infrastructure without requiring substantial application redesign.

### Primary Objectives

- Establish a stable and maintainable development workspace.
- Deploy Home Assistant and supporting infrastructure locally.
- Integrate existing Leviton smart switches and dimmers.
- Establish local AI inference through Ollama.
- Implement local speech recognition and synthesis.
- Develop a custom conversational agent.
- Implement secure and deterministic device interaction.
- Develop a browser-based assistant satellite.
- Introduce multimodal and hands-free interaction.
- Prepare the platform for dedicated home lab deployment.

### Initial Non-Goals

The following are not required for the initial local development MVP:

- Kubernetes.
- Multi-node high availability.
- Distributed AI inference.
- Custom hardware manufacturing.
- Mobile application development.
- Autonomous security system operation.
- Cloud-based AI inference.
- Google Nest implementation.
- UniFi implementation.
- Continuous audio or video recording.
- Advanced household personalization.

These capabilities may be reconsidered through subsequent roadmap revisions.

## 3. Roadmap Management

### 3.1 Status Definitions

| Status      | Description                                                   |
| ----------- | ------------------------------------------------------------- |
| Not Started | Work has not begun.                                           |
| In Progress | Implementation is actively underway.                          |
| Blocked     | Progress depends on an unresolved issue or dependency.        |
| In Review   | Implementation is complete but requires validation or review. |
| Complete    | Acceptance criteria have been satisfied and verified.         |
| Deferred    | Implementation has intentionally been postponed.              |
| Cancelled   | The capability is no longer planned.                          |

Task completion is represented using Markdown checkboxes.

- `[ ]` — Outstanding.
- `[x]` — Completed and verified.

A task must not be marked complete solely because code has been generated.

### 3.2 Roadmap Maintenance

The roadmap must be reviewed before beginning implementation and updated as part of each relevant change.

Updates should include:

- Completed tasks.
- Current phase status.
- Newly discovered dependencies.
- Technical blockers.
- Changes to acceptance criteria.
- Deferred work.
- Relevant architectural decisions.
- Actual validation results.

New tasks may be introduced when they are necessary to satisfy existing objectives.

Material changes to scope, architecture, security, infrastructure, or implementation priorities require explicit approval.

Completed phases should remain in the document to preserve implementation history.

### 3.3 Current Focus

| Attribute                  | Value                                         |
| -------------------------- | --------------------------------------------- |
| Current phase              | Phase 8 — Assistant Web and Browser Satellite |
| Current milestone          | M4 — Voice-controlled lighting MVP            |
| Overall status             | In Progress                                   |
| Development environment    | Windows / Docker Desktop                      |
| Production target          | Linux home lab                                |
| Initial device integration | Leviton                                       |
| Initial satellite          | Windows workstation / browser                 |
| Last reviewed              | 2026-12-21                                    |

See the [local development guide](README.md) for setup and validation. Unchecked tasks may have partial implementations awaiting verification.

## 4. Milestone Overview

| Milestone | Description                         | Required phases | Status      |
| --------- | ----------------------------------- | --------------- | ----------- |
| M0        | Stable development foundation       | 0–1             | Complete    |
| M1        | Operational home automation         | 2–3             | Complete    |
| M2        | Local AI and speech infrastructure  | 4–5             | Complete    |
| M3        | Secure conversational agent         | 6–7             | Complete    |
| M4        | Voice-controlled lighting MVP       | 8–9             | Not Started |
| M5        | Multimodal and hands-free assistant | 10–11           | Not Started |
| M6        | Persistent and resilient assistant  | 12–13           | Not Started |
| M7        | Home lab deployment readiness       | 14              | Not Started |
| M8        | Expanded household ecosystem        | 15+             | Deferred    |

## 5. Phase Overview

| Phase | Description                                        | Status      |
| ----: | -------------------------------------------------- | ----------- |
|     0 | Repository bootstrap and engineering foundation    | Complete    |
|     1 | Local container infrastructure                     | Complete    |
|     2 | Home Assistant deployment                          | Complete    |
|     3 | Leviton device integration                         | Complete    |
|     4 | Ollama and local AI integration                    | Complete    |
|     5 | Local speech processing infrastructure             | Complete    |
|     6 | Assistant API foundation                           | Complete    |
|     7 | Agent orchestration and secure device tools        | Complete    |
|     8 | Assistant Web and browser satellite                | Not Started |
|     9 | End-to-end voice interaction                       | Not Started |
|    10 | Multimodal vision capabilities                     | Not Started |
|    11 | Wake word and hands-free interaction               | Not Started |
|    12 | Persistence and contextual memory                  | Not Started |
|    13 | Observability, security, and operational hardening | Not Started |
|    14 | Home lab deployment preparation                    | Not Started |
|    15 | Google Nest integration                            | Deferred    |
|    16 | UniFi integration                                  | Deferred    |
|    17 | Dedicated assistant satellites                     | Deferred    |
|    18 | Advanced household intelligence                    | Deferred    |

The detailed plan currently extends through Phase 13. Its acceptance criteria and completion gate remain to be defined. Phases 14–18 are listed here at overview level.

Independent tasks may be implemented in parallel when dependencies are satisfied and doing so does not compromise security or architectural consistency.

---

## Phase 0 — Repository Bootstrap and Engineering Foundation

**Status:** Complete

**Milestone:** M0

**Dependencies:** None

### Objective

Establish a stable, reproducible, and maintainable Nx development workspace.

### Deliverables

#### Repository

- [x] Verify Git repository initialization.
- [x] Establish root `README.md`.
- [x] Establish root `AGENTS.md`.
- [x] Establish `docs/development/ROADMAP.md`.
- [x] Establish documentation directory conventions with [library](../libs/README.md), [infrastructure](../infrastructure/README.md) and [deployment](../deployment/README.md) guides under `docs/`.
- [x] Configure `.gitignore`.
- [x] Ensure secrets and generated runtime files are excluded from Git.

#### Development Toolchain

- [x] Verify installed Node.js version.
- [x] Select and document the supported Node.js runtime.
- [x] Pin the pnpm version.
- [x] Verify Nx package version alignment.
- [x] Resolve TypeScript peer dependency compatibility.
- [x] Review approved dependency build scripts.
- [x] Verify dependency supply-chain policies.
- [x] Review deprecated dependencies.
- [x] Perform an initial dependency vulnerability audit.
- [x] Enable strict peer dependency validation where compatible.

#### Applications

- [x] Generate the NestJS Assistant API.
- [x] Generate the React and Vite Assistant Web.
- [x] Configure React Router.
- [x] Configure ESLint.
- [x] Configure Prettier.
- [x] Configure strict TypeScript.
- [x] Configure Vitest.
- [x] Verify NestJS decorator metadata support in tests.
- [x] Configure Playwright.
- [x] Establish initial Nx project tags.
- [x] Configure architectural module boundaries.

#### Developer quality checks

- [x] Configure Husky, ESLint, Prettier, lint-staged and Conventional Commits.
- [x] Configure affected lint and type checks with isolated unit tests before push.
- [x] Verify the [CI workflow](../../.github/workflows/ci.yml) on GitHub.

#### Architecture Documentation

- [x] Document the system architecture.
- [x] Document the voice processing architecture.
- [x] Document the agent execution architecture.
- [x] Establish ADR conventions.
- [x] Record [initial architectural decisions](../adr/README.md#bootstrap-decisions).
- [x] Establish initial security and privacy requirements.

### Verification notes

- ADR-0001 through ADR-0003 document the workspace, application boundaries and Home Assistant ownership. The hosted Ubuntu run below verified a fresh checkout with a frozen install, application checks and builds.
- [ADR-0004](../adr/0004-change-validation.md) documents the commit and push checks. Local CI checks and builds passed. Commitlint accepted a conventional message and rejected an invalid one. [GitHub Actions run 50698307211](https://github.com/chauvd/home-assist/actions/runs/50698307211) passed for `f3ea10f` on `main`. Branch protection remains unverified.
- Reviewed both scripts allowed by [pnpm workspace policy](../../pnpm-workspace.yaml). Nx 24.1.1 checks platform support and can update the Nx Cloud client when configured. `@parcel/watcher` 2.6.0 runs `node-gyp rebuild` only when a source build is explicitly requested.
- Reviewed the [architecture and privacy requirements](../../README.md), [agent execution rules](../../AGENTS.md#13-agent-architecture), [development guide](README.md) and [ADR template](../adr/README.md#template). Checked relative documentation links and Markdown fences.
- Git resolves to the Home Assist repository root. `node scripts/check-workspace.mjs` passed the pnpm pin and ignore checks. `git ls-files -ci --exclude-standard` found no tracked files matching ignore rules.
- Node.js 26.15.1 is installed. The workspace pins pnpm 12.30.1 and enables strict peer validation. Nx and all direct Nx plugins match 24.1.1.
- Reviewed eight lockfile deprecations across `glob` (three versions), `inflight`, `memfs`, `node-abort-controller`, `uuid` and `whatwg-encoding`.
- `pnpm audit` reported 25 vulnerabilities (1 critical, 8 high, 15 moderate, 1 low). Remediation remains open. Prioritize the critical finding in `websocket-driver`.
- Local Nx discovered all four projects. All nine uncached lint, typecheck and build tasks passed, along with both direct API TypeScript checks. All four Vitest tests passed, including the NestJS controller test that requires constructor injection.
- NVM still blocked pnpm in the sandbox (NVM4306). Under the Windows user profile, pnpm 12.30.1 discovered all four Nx projects and reported no peer issues with TypeScript 6.0.3. `pnpm install --frozen-lockfile` passed the supply-chain checks in the existing workspace.
- All six application and test TypeScript configurations passed strict compilation. All four projects have platform and type tags. ESLint rejected a relative import from the web app into the API. See the [dependency rules](../libs/README.md#dependency-rules). API E2E execution remains unsafe because teardown kills the process on the configured port.

### Acceptance Criteria

- Dependencies install successfully using the committed lockfile.
- No unresolved incompatible peer dependencies remain.
- Nx discovers all expected projects.
- Existing application build targets succeed.
- Existing lint targets succeed.
- Existing unit test targets succeed.
- TypeScript validation succeeds.
- Repository instructions and development documentation are available.
- The workspace can be reproduced without undocumented manual changes.

### Completion Gate

The development workspace is ready for infrastructure and application implementation.

---

## Phase 1 — Local Container Infrastructure

**Status:** Complete

**Milestone:** M0

**Dependencies:** Phase 0

### Objective

Establish a portable Docker Compose development environment.

### Deliverables

- [x] Establish root `compose.yaml`.
- [x] Establish local development Compose overrides where required.
- [x] Establish `.env.example`.
- [x] Document environment variable requirements.
- [x] Configure internal Docker networking.
- [x] Configure persistent storage conventions.
- [x] Establish container image versioning conventions.
- [x] Establish container health check conventions.
- [x] Configure application development containers.
- [x] Support frontend and backend development workflows.
- [x] Document host-based development alternatives.
- [x] Establish PowerShell development scripts where beneficial.
- [x] Document service startup and shutdown procedures.
- [x] Document Docker Desktop networking limitations.
- [x] Establish safe container and volume management procedures.

### Verification notes

- On Windows with Docker Desktop and Linux containers, both the base and merged Compose configurations validated. The [local stack](../deployment/README.md#local-containers) built with a frozen lockfile and both services became healthy. Only the web service published a host port, bound to `127.0.0.1:4200`.
- The [PowerShell smoke test](../../scripts/test-compose.ps1) verified the page and proxied API before and after a stop and start. A temporary file in the API cache volume survived and was removed. Neither service needs household credentials.
- Web lint, typecheck and build passed uncached. All four Vitest tests passed. The Compose files use Linux containers, relative paths and named volumes for portability. Testing ran on Docker Desktop for Windows.

### Acceptance Criteria

- Docker Compose configuration validates successfully.
- The development environment can be started using documented commands.
- Application services can communicate over the internal Docker network.
- Internal infrastructure ports are not unnecessarily exposed.
- Persistent data survives ordinary container restarts.
- No credentials are committed to source control.
- Development workflows support Windows.
- The deployment structure remains portable to Linux.

### Completion Gate

A reproducible local infrastructure foundation exists for subsequent services.

---

## Phase 2 — Home Assistant Deployment

**Status:** Complete

**Milestone:** M1

**Dependencies:** Phase 1

### Objective

Deploy Home Assistant as the independent household automation and device integration platform.

### Deliverables

- [x] Deploy Home Assistant Container.
- [x] Add [whole-platform startup, shutdown and refresh](../deployment/README.md#whole-platform) while keeping both Compose projects independent.
- [x] Configure persistent Home Assistant storage.
- [x] Separate version-controlled configuration from runtime state.
- [x] Configure timezone.
- [x] Establish initial Home Assistant administration (owner setup confirmed by user).
- [x] Document initial onboarding.
- [x] Document credential management.
- [x] Document Home Assistant REST API access.
- [x] Document Home Assistant WebSocket API access.
- [x] Verify authenticated API connectivity.
- [x] Verify entity state retrieval.
- [x] Verify Home Assistant event subscriptions.
- [x] Establish initial backup and recovery procedures.
- [x] Document Docker Desktop device discovery limitations.

### Verification notes

- The independent [Home Assistant project](../deployment/README.md#home-assistant-container) was verified on Windows with Docker Desktop while the application services were stopped.
- Two platform starts created missing applications and then retained their container IDs. Home Assistant's start time stayed unchanged. The HTTP smoke test passed. Shutdown, refresh and pull failure were tested with simulated Docker commands to avoid interrupting Home Assistant.
- Compose validated. Home Assistant 2026.12.3 became healthy on loopback port 8123 with `TZ=America/Toronto`. The generated configuration checksum matched across a restart. The UI returned HTTP 200 and the anonymous REST check returned 401. Workspace ignore checks passed.
- The user confirmed the [PowerShell API check](../../scripts/test-home-assistant.ps1) passed against the live instance. It retrieved `sun.sun` over authenticated REST, authenticated the WebSocket and received acknowledgement of the `state_changed` subscription. The check ends before event delivery. The application time zone remains unconfirmed.
- The [host backup directory](../deployment/README.md#backup-and-recovery) is mounted at `/config/backups`. Verified the existing archive copy by SHA-256 and tested container writes from Windows. The recreated service returned HTTP 200. Automatic backup settings and a recovery rehearsal remain unverified.

### Acceptance Criteria

- Home Assistant is accessible from the development workstation.
- Home Assistant configuration persists across container restarts.
- Authenticated REST and WebSocket communication is verified.
- Home Assistant remains operational independently of the custom assistant.
- Runtime credentials and authentication state are excluded from Git.
- Backup and recovery procedures are documented.

### Completion Gate

Home Assistant is operational and available as the authoritative device integration platform.

---

## Phase 3 — Leviton Device Integration

**Status:** Complete

**Milestone:** M1

**Dependencies:** Phase 2

### Objective

Integrate existing or newly installed Leviton smart switches and dimmers into Home Assistant.

### Deliverables

#### Integration Assessment

- [x] Inventory Leviton device models.
- [x] Identify device firmware versions.
- [x] Identify supported communication protocols.
- [x] Determine Matter compatibility.
- [x] Determine vendor cloud integration compatibility.
- [x] Document local and cloud-dependent control options.
- [x] Select the initial integration approach (Matter over Wi-Fi).

#### Device Configuration

- [x] Configure the selected Home Assistant integration.
- [x] Discover or import supported devices.
- [x] Establish consistent entity naming conventions.
- [x] Organize devices into Home Assistant areas.
- [x] Classify devices according to their physical function.
- [x] Identify approved lighting entities.
- [x] Establish representative lighting scenes.

#### Validation

- [x] Verify device state retrieval.
- [x] Verify on and off control.
- [x] Verify dimming control.
- [x] Verify physical switch state synchronization.
- [x] Verify state change events.
- [x] Evaluate internet outage behaviour where practical.
- [x] Document observed integration limitations.

### Verification notes

- On 2026-12-21 the owner confirmed successful Matter pairing of the [D26HD](../infrastructure/README.md#leviton-d26hd) running firmware 2.4.5 with Home Assistant OS. The vendor cloud integration does not explicitly list this model. The selected Matter path uses local control. No separate cloud compatibility test or internet outage result was reported.
- The owner confirmed the connected load is a light and reported checking its state and controlling it manually in Home Assistant. The owner subsequently confirmed completion of the remaining Phase 3 checklist. This records owner validation of the Home Assistant setup. No automated control has been authorized.
- The owner reported setting up Home Assistant OS on Hyper-V, recreating the home and configuring automatic backups. The legacy container was stopped with its volume retained. This checkout uses the [external provider](../deployment/README.md#independently-managed-home-assistant). Phase 2 API results apply to the original container.
- The original Docker bridge lacked non-loopback IPv6. Pairing succeeded on the VM. Hyper-V switch details and VM backup recovery have not been independently verified.

### Acceptance Criteria

- At least one representative Leviton lighting device is available through Home Assistant.
- Device state can be retrieved reliably.
- Approved lighting devices can be controlled manually through Home Assistant.
- Dimming functionality is verified where supported.
- Device entities are explicitly classified.
- Local versus cloud dependencies are documented.
- Physical device validation is performed with explicit user approval.

### Completion Gate

Home Assistant can reliably control an approved lighting device.

### Fallback

If Matter commissioning is incompatible with the Windows development environment, document the limitation and use an approved supported alternative.

Matter commissioning may be deferred until Linux home lab deployment.

---

## Phase 4 — Ollama and Local AI Integration

**Status:** Complete

**Milestone:** M2

**Dependencies:** Phase 1

### Objective

Establish configurable local language model inference with GPU-enabled Docker.

### Deliverables

- [x] Verify the existing Ollama installation.
- [x] Inventory installed models.
- [x] Document available inference hardware.
- [x] Establish container-to-host connectivity.
- [x] Restrict Ollama network exposure.
- [x] Establish configurable model identifiers.
- [x] Define language model provider contracts.
- [x] Implement an Ollama provider adapter.
- [x] Implement provider health checks.
- [x] Support basic conversational requests.
- [x] Support streaming responses.
- [x] Support cancellation.
- [x] Evaluate structured output support.
- [x] Evaluate tool-calling support.
- [x] Implement response validation.
- [x] Establish inference timeout and concurrency limits.
- [x] Document model selection criteria.
- [x] Establish mocked provider tests.
- [x] Deploy GPU-enabled Ollama in Docker and verify model migration.

### Verification notes

- Native Ollama 0.40.25 listened on Windows loopback only. The workstation has an Intel Core Ultra 9 275HX, integrated Intel graphics and an NVIDIA GeForce RTX 5080 Laptop GPU. The installed `qwen3:latest` and `gemma4:12b` models both reported completion and tool support. Gemma also reported vision and audio. Qwen reported about 5.6 GB allocated in VRAM during evaluation.
- After removing the native deployment option, Compose listed only `api`, `ollama` and `web`. Platform command tests, GPU readiness, a live chat request, API lint and build, and all 32 Vitest tests passed.
- [ADR-0006](../adr/0006-docker-ollama.md) records the Docker deployment. Imported 20 verified files without downloading weights. Both model digests matched native inventory. Docker Ollama 0.40.25 reported Qwen at 100% GPU on the RTX 5080. The private service has no published port. The API connects directly to the Docker service.
- Qwen3 generated 96 tokens per request with the same synthetic prompt and settings. Median generation speed across three warm requests was 90.9 tokens/s in Docker and 73.5 tokens/s on Windows. Median warm request times were 1.079 s and 1.328 s respectively. These small sequential samples exclude the first request and do not establish a general performance advantage.
- The [chat endpoint](README.md#local-chat) returned a complete reply through the web proxy and streamed deltas followed by a completion event. During a long stream, a concurrent request returned 429. After client cancellation, another request succeeded. The application smoke test passed.
- Synthetic native Qwen evaluations returned the requested integer using a JSON schema and selected the expected mock tool with its argument. No tools executed. These checks do not establish reliability on other prompts or models.
- Both API compiler checks, all nine uncached Nx lint, typecheck and build tasks, and 32 Vitest tests passed. Mocked tests cover cancellation, timeout, provider errors, model rejection, input validation and malformed streams.

### Acceptance Criteria

- Containerized applications can communicate with the private Ollama service.
- Ollama is not publicly exposed.
- Model identifiers are configurable.
- A conversational request can be completed locally.
- Streaming and cancellation behaviour are verified.
- Provider failures are handled predictably.
- Unit tests do not require live Ollama inference.

### Completion Gate

The platform can perform local language model inference through a replaceable provider interface.

---

## Phase 5 — Local Speech Processing Infrastructure

**Status:** Complete

**Milestone:** M2

**Dependencies:** Phase 1

### Objective

Establish local speech recognition and speech synthesis services.

### Deliverables

#### Speech-to-Text

- [x] Deploy a Wyoming-compatible Faster Whisper service.
- [x] Configure speech recognition models.
- [x] Configure supported languages.
- [x] Establish persistent model storage.
- [x] Define speech-to-text provider contracts.
- [x] Implement a Wyoming speech recognition adapter.
- [x] Validate supported audio formats.
- [x] Establish audio conversion requirements.
- [x] Verify transcription using prerecorded audio fixtures.

#### Text-to-Speech

- [x] Deploy a Wyoming-compatible Piper service.
- [x] Configure an initial voice.
- [x] Establish persistent voice model storage.
- [x] Define text-to-speech provider contracts.
- [x] Implement a Wyoming speech synthesis adapter.
- [x] Verify generated audio output.
- [x] Document supported audio formats.

#### Operational Requirements

- [x] Configure service health checks.
- [x] Establish processing timeouts.
- [x] Establish audio payload limits.
- [x] Support cancellation where applicable.
- [x] Document CPU and memory requirements.
- [x] Establish speech service integration tests.

### Verification notes

- [ADR-0007](../adr/0007-local-speech.md) records the optional speech profile. [Provisioning](../deployment/README.md#speech-services) and repeated offline startup passed on Windows Docker Desktop. Whisper 3.13.0 and Piper 2.5.7 were healthy with local files only. Docker reported three members on the internal speech network and zero on the download network. After a test, Whisper used 152 MiB and Piper 142 MiB. These observations are not peak requirements.
- The [speech smoke test](../../scripts/test-speech.mjs) transcribed a prerecorded synthetic English fixture and verified nonempty PCM WAV output. Piper produced 16 kHz audio. Whisper tiny-int8 recognized the key words but substituted “when” for “and” in the original sentence. The test checks keywords. No household recording or physical device was used.
- Live checks rejected malformed and oversized inputs. Loopback test servers covered cancellation, concurrency, timeouts, invalid protocol frames and service errors. All 57 Vitest tests, nine uncached Nx tasks, three direct API TypeScript checks and the application smoke test passed.

### Acceptance Criteria

- A prerecorded audio fixture can be transcribed locally.
- A text response can be synthesized into playable audio locally.
- Speech processing does not require an external cloud service.
- Service failures produce meaningful application errors.
- Audio payload limits are enforced.
- Raw audio is not persisted by default.

### Completion Gate

Local speech recognition and synthesis are available through defined provider interfaces.

---

## Phase 6 — Assistant API Foundation

**Status:** Complete

**Milestone:** M3

**Dependencies:** Phases 0–2

### Objective

Establish the trusted NestJS backend and application composition layer.

### Deliverables

- [x] Establish application module organization.
- [x] Configure typed environment validation.
- [x] Establish application configuration conventions. See [ADR-0008](../adr/0008-configuration.md) and the [configuration workflow](../infrastructure/configuration.md).
- [x] Establish API request and response conventions.
- [x] Publish [OpenAPI discovery and a local API reference](api.md#discover-endpoints).
- [x] Establish runtime input validation.
- [x] Configure structured error handling.
- [x] Configure structured logging.
- [x] Establish correlation identifiers.
- [x] Implement application health endpoints.
- [x] Implement dependency health reporting.
- [x] Establish shared browser-compatible contracts.
- [x] Establish Home Assistant provider contracts.
- [x] Implement Home Assistant REST integration.
- [x] Implement Home Assistant WebSocket integration.
- [x] Implement entity state retrieval.
- [x] Implement area resolution.
- [x] Establish real-time communication contracts.
- [x] Establish graceful shutdown behaviour.
- [x] Establish the initial client authentication approach.
- [x] Configure backend authorization foundations.
- [x] Establish API unit and integration tests.

### Acceptance Criteria

- The Assistant API starts successfully in the development environment.
- Required configuration is validated at startup.
- Application and dependency health can be inspected.
- Home Assistant connectivity can be verified.
- Entity information can be retrieved through controlled application interfaces.
- Privileged credentials remain backend-only.
- Authentication and authorization requirements are established before device mutation endpoints are exposed.
- Relevant automated tests pass.

### Completion Gate

The trusted application backend is ready to host conversational and device interaction capabilities.

### API verification

On 2026-12-21, the running API image lacked shared contracts and returned 404 for discovery. After a targeted API rebuild, the web proxy on port 4200 returned HTTP 200 for the reference and served an OpenAPI 3.0.3 document with 11 paths. The [Compose smoke test](../../scripts/test-compose.ps1) now checks both endpoints.

On 2026-12-21, the compiled API's OpenAPI 3.0.3 document passed validation against the [official schema](https://spec.openapis.org/oas/3.0/schema/2024-10-18). The local reference included all 11 paths and the root advertised both discovery links. All 93 Vitest tests, 11 uncached Nx tasks and three direct API TypeScript checks passed after adding discovery.

On 2026-12-21, 91 Vitest tests, 11 uncached Nx tasks, three direct API TypeScript checks and Compose validation with and without the settings overlay passed. Tests covered authentication, allowlist enforcement, request correlation, error redaction, speech probes, disconnects and shutdown. The compiled host API and [read-only check](../../scripts/test-assistant-home.mjs) passed against a synthetic loopback REST and WebSocket server, including device area inheritance. No household device or real credential was used.

Phase 6 closed on 2026-12-21 after repeating the 93 tests, 11 uncached Nx tasks, direct API type checks, compiled loopback integration and web proxy discovery checks. [ADR-0009](../adr/0009-read-only-home-access.md) covers local read access. The Compose API retains its existing network isolation. No device mutation routes are exposed.

**Deployment follow-up.** Live HAOS access remains unverified. Before relying on household state, run the [host API check](api.md) against the independent VM with a trusted HTTPS origin or secure loopback tunnel, separate credentials and an explicitly approved light.

### Configuration verification

On 2026-12-21, workspace lint, typechecking, builds, isolated Vitest and Compose overlay validation passed. A compiled host API accepted a CLI reload with synthetic settings. Tests covered rejected and concurrent changes, rollback and an active chat stream. Vite denied access to the configuration example. Live container reload remains unverified. The operator key covers only local configuration management. The separate local reader key covers approved state reads. Browser authentication and device mutations remain outside this phase.

---

## Phase 7 — Agent Orchestration and Secure Device Tools

**Status:** Complete

**Milestone:** M3

**Dependencies:** Phases 3, 4, and 6

### Objective

Implement a custom conversational agent with controlled access to household automation.

### Deliverables

#### Agent Foundation

- [x] Define agent request and response contracts.
- [x] Establish conversation session handling.
- [x] Establish prompt management conventions.
- [x] Establish intent routing.
- [x] Support general conversational requests.
- [x] Support deterministic Home Assistant command handling.
- [x] Establish structured tool invocation.
- [x] Implement a tool registry.
- [x] Implement tool input validation.
- [x] Implement bounded tool execution.
- [x] Implement cancellation.
- [x] Implement agent execution limits.

#### Authorization

- [x] Define device authorization policies.
- [x] Establish explicit entity allowlists.
- [x] Establish device classification requirements.
- [x] Implement deny-by-default handling.
- [x] Establish service and entity operation restrictions.
- [x] Implement policy evaluation before execution.
- [x] Establish confirmation requirements for future sensitive actions.
- [x] Establish audit event contracts.
- [x] Test prompt injection and authorization bypass scenarios.

#### Initial Tools

- [x] List approved entities.
- [x] Retrieve approved entity state.
- [x] Retrieve Home Assistant areas.
- [x] Turn approved lighting entities on.
- [x] Turn approved lighting entities off.
- [x] Adjust approved lighting brightness.
- [x] Activate approved lighting scenes.
- [x] Verify resulting device state where practical.

#### Agent Reliability

- [x] Handle invalid tool arguments.
- [x] Handle unknown entities.
- [x] Handle ambiguous device references.
- [x] Handle unavailable devices.
- [x] Handle denied operations.
- [x] Handle unavailable AI providers.
- [x] Prevent uncontrolled agent loops.
- [x] Distinguish requested, executed, and verified actions.

### Acceptance Criteria

- Text-based requests can be processed through the agent.
- Approved lighting commands can be executed through validated tools.
- Unauthorized entities and operations are rejected.
- The language model cannot bypass authorization policies.
- Deterministic Home Assistant command paths enforce equivalent authorization.
- The agent does not expose arbitrary service execution.
- Device action results are reported accurately.
- Automated tests do not interact with physical household devices.
- Security-sensitive policy tests pass.

### Completion Gate

A secure text-based conversational agent can interact with approved lighting entities.

### Verification and deployment follow-up

Phase 7 and milestone M3 closed on 2026-12-21. The final checks repeated all 149 tests, 11 uncached Nx tasks, three API TypeScript checks, the compiled agent simulation, OpenAPI schema validation and discovery through the Docker web proxy. Phase 8 is next.

On 2026-12-21, the [single-turn agent](api.md#read-only-agent) passed 25 focused tests as part of 118 Vitest tests, 11 uncached Nx tasks and three direct API TypeScript checks. The compiled API passed a synthetic REST and WebSocket check for listing, area resolution, denied mutations, rejected IDs and unavailable inference. The OpenAPI document validated with 12 paths. No physical devices were used.

On 2026-12-21, the expanded agent passed 149 Vitest tests, 11 uncached Nx tasks and three direct API TypeScript checks. Tests covered bounded sessions, role separation, prompt injection, credential isolation, area filtering, invalid actions, scene membership, verification and uncertain delivery. A compiled API check against a synthetic Home Assistant server confirmed area listing, rejection of the reader key for writes and a single verified light command. The 13-path OpenAPI document passed schema validation. The rebuilt Docker API served the updated reference through port 4200 and denied an unauthenticated action with 401.

[ADR-0010](../adr/0010-agent-lighting-policy.md) defines the approved opt-in writer and confirmation policy. The [writer runbook](api.md#optional-lighting-writer) documents configuration and outcomes. Writer access remains disabled on the development deployment. Review the local policy before enabling a household target. Live HAOS and hardware operations were not tested.

---

## Phase 8 — Assistant Web and Browser Satellite

**Status:** Not Started

**Milestone:** M4

**Dependencies:** Phase 6

### Objective

Develop the initial user-facing assistant application and browser-based satellite.

### Deliverables

#### Application Foundation

- [ ] Establish application layout.
- [ ] Establish React Router navigation.
- [ ] Establish dashboard layout.
- [ ] Establish fullscreen satellite layout.
- [ ] Establish settings layout.
- [ ] Establish API client contracts.
- [ ] Establish client authentication.
- [ ] Establish connection state management.
- [ ] Establish application error handling.
- [ ] Establish accessible interface conventions.

#### Initial Routes

- [ ] `/`
- [ ] `/assistant`
- [ ] `/satellite`
- [ ] `/settings`
- [ ] `/settings/media`
- [ ] `/admin/diagnostics`

#### Conversational Interface

- [ ] Implement text input.
- [ ] Implement conversational transcripts.
- [ ] Implement streaming response rendering.
- [ ] Implement cancellation.
- [ ] Implement connection recovery.
- [ ] Implement processing indicators.
- [ ] Implement error presentation.

#### Media Device Management

- [ ] Enumerate available microphones.
- [ ] Enumerate available speakers where supported.
- [ ] Enumerate available cameras.
- [ ] Implement device selection.
- [ ] Implement microphone permission handling.
- [ ] Implement camera permission handling.
- [ ] Implement microphone testing.
- [ ] Implement audio playback testing.
- [ ] Implement visible media activation indicators.
- [ ] Implement media resource cleanup.

#### Testing

- [ ] Establish React component tests.
- [ ] Establish mocked API tests.
- [ ] Establish Playwright navigation tests.
- [ ] Establish simulated media permission tests.
- [ ] Establish connection failure tests.

### Acceptance Criteria

- The web application can communicate with the Assistant API.
- Text-based conversations are functional.
- Users can select available media devices.
- Media permission denial is handled gracefully.
- Microphone and camera activation are visible.
- Long-lived assistant sessions survive appropriate route transitions.
- Privileged backend credentials are not exposed to the browser.
- Relevant frontend and browser tests pass.

### Completion Gate

The Windows workstation can function as an interactive browser-based assistant satellite.

---

## Phase 9 — End-to-End Voice Interaction

**Status:** Not Started

**Milestone:** M4

**Dependencies:** Phases 5, 7, and 8

### Objective

Deliver the initial voice-controlled home automation MVP.

### Deliverables

- [ ] Implement push-to-talk activation.
- [ ] Implement microphone audio capture.
- [ ] Implement supported audio encoding or conversion.
- [ ] Implement bounded audio transfer.
- [ ] Integrate speech-to-text processing.
- [ ] Display recognized speech.
- [ ] Route transcribed commands through the agent.
- [ ] Execute approved Home Assistant tools.
- [ ] Verify device action results.
- [ ] Generate conversational responses.
- [ ] Integrate text-to-speech processing.
- [ ] Implement browser audio playback.
- [ ] Implement cancellation throughout the voice pipeline.
- [ ] Establish listening, processing, and speaking states.
- [ ] Handle microphone and speech service failures.
- [ ] Handle unavailable AI inference.
- [ ] Handle unavailable Home Assistant connectivity.
- [ ] Establish end-to-end voice tests using prerecorded audio.
- [ ] Establish opt-in physical device validation.
- [ ] Establish initial voice processing latency measurements.

### MVP Acceptance Scenario

The user opens the Assistant Web application and activates push-to-talk.

The user speaks:

> Turn on the kitchen lights and dim them to fifty percent.

The system:

1. Captures microphone audio.
2. Transcribes the audio locally.
3. Resolves the requested lighting entity.
4. Validates the requested action.
5. Authorizes the entity and operation.
6. Executes the command through Home Assistant.
7. Verifies the resulting device state where practical.
8. Generates an appropriate response.
9. Synthesizes the response locally.
10. Plays the response through the workstation speaker.
11. Displays the conversation and execution outcome.

### Acceptance Criteria

- The complete voice pipeline operates locally.
- At least one approved Leviton lighting entity can be controlled by voice.
- Unauthorized operations are rejected.
- Device action outcomes are represented accurately.
- Audio is not retained by default.
- Failures produce meaningful user feedback.
- Manual Home Assistant control remains available when the custom assistant fails.
- The deterministic test suite passes.
- Physical device validation is explicitly authorized and recorded.

### Completion Gate

**M4 — Voice-Controlled Lighting MVP**

The initial local development MVP is operational.

---

## Phase 10 — Multimodal Vision Capabilities

**Status:** Not Started

**Milestone:** M5

**Dependencies:** Phases 4, 6, and 8

### Objective

Enable explicit user-requested visual interaction using locally hosted multimodal models.

### Deliverables

- [ ] Evaluate compatible Ollama vision models.
- [ ] Define vision provider contracts.
- [ ] Implement a vision provider adapter.
- [ ] Implement explicit webcam activation.
- [ ] Implement single-image capture.
- [ ] Implement image preview.
- [ ] Implement image format validation.
- [ ] Implement image size limits.
- [ ] Implement local image analysis.
- [ ] Integrate image context into conversations.
- [ ] Support cancellation.
- [ ] Establish camera privacy controls.
- [ ] Establish image processing tests.
- [ ] Document model and hardware limitations.

### Acceptance Criteria

- Users can explicitly capture an image from the workstation camera.
- Images can be analyzed by a local multimodal model.
- Camera activation is clearly indicated.
- Images are not retained by default.
- Images are not transmitted to external services.
- Unsupported models and formats are handled gracefully.

### Completion Gate

The assistant supports user-initiated local visual understanding.

---

## Phase 11 — Wake Word and Hands-Free Interaction

**Status:** Not Started

**Milestone:** M5

**Dependencies:** Phase 9

### Objective

Introduce hands-free assistant activation without compromising privacy.

### Deliverables

- [ ] Evaluate openWakeWord.
- [ ] Evaluate browser-based wake word processing.
- [ ] Evaluate native satellite requirements.
- [ ] Document browser background execution limitations.
- [ ] Select an appropriate wake word architecture.
- [ ] Establish explicit user opt-in.
- [ ] Implement wake word activation.
- [ ] Implement voice activity detection.
- [ ] Implement listening timeouts.
- [ ] Implement silence detection.
- [ ] Implement microphone mute controls.
- [ ] Implement activation indicators.
- [ ] Implement false activation handling.
- [ ] Evaluate acoustic echo cancellation.
- [ ] Evaluate interruption and barge-in behaviour.
- [ ] Establish wake word evaluation fixtures.

### Acceptance Criteria

- Hands-free interaction requires explicit enablement.
- Wake word processing occurs locally.
- Continuous audio recording is not enabled.
- Audio is not continuously transmitted to remote services.
- Users can disable listening immediately.
- Wake word activation and microphone state are visible.
- False activations and background execution limitations are documented.

### Completion Gate

The assistant supports privacy-conscious hands-free activation.

---

## Phase 12 — Persistence and Contextual Memory

**Status:** Not Started

**Milestone:** M6

**Dependencies:** Phases 6–9

### Objective

Introduce persistent application state and explicitly authorized assistant memory.

### Deliverables

- [ ] Define persistence requirements.
- [ ] Select a PostgreSQL data access approach.
- [ ] Deploy PostgreSQL.
- [ ] Configure persistent database storage.
- [ ] Establish database migrations.
- [ ] Establish repository interfaces.
- [ ] Implement user preferences.
- [ ] Implement satellite configuration persistence.
- [ ] Implement authorized entity mapping persistence.
- [ ] Implement audit event persistence.
- [ ] Implement optional conversation history.
- [ ] Define assistant memory semantics.
- [ ] Implement explicitly retained contextual memory.
- [ ] Establish retention policies.
- [ ] Implement data deletion mechanisms.
- [ ] Establish backup and restore procedures.
- [ ] Establish database integration tests.

### Acceptance Criteria

- Application state persists across service restarts.
- Database migrations are reproducible.
- Sensitive data retention is configurable.
- Conversation history and long-term memory are not enabled without appropriate configuration.
- Users can remove retained assistant data.
- Home Assistant remains authoritative for device state.
- Database integration tests use isolated infrastructure.

### Completion Gate

The assistant can retain authorized preferences, configuration, and contextual information.

---

## Phase 13 — Observability, Security, and Operational Hardening

**Status:** Not Started

**Milestone:** M6

**Dependencies:** Phases 6–9

### Objective

Prepare the local platform for reliable continuous operation.

Security and reliability requirements apply throughout earlier phases. This phase consolidates and validates operational hardening rather than introducing security for the first time.

### Deliverables

#### Observability

- [ ] Establish OpenTelemetry instrumentation.
- [ ] Implement request tracing.
- [ ] Implement provider dependency tracing.
- [ ] Implement inference duration measurements.
- [ ] Implement speech processing measurements.
- [ ] Implement tool execution measurements.
- [ ] Implement service availability reporting.
- [ ] Establish operational dashboards.
- [ ] Establish log retention policies.
- [ ] Verify sensitive data exclusion from telemetry.

#### Security

- [ ] Establish a documented threat model.
- [ ] Review authentication mechanisms.
- [ ] Review authorization policies.
- [ ] Review agent prompt injection protections.
- [ ] Review physical device execution boundaries.
- [ ] Review credential storage.
- [ ] Review container permissions.
- [ ] Review published network ports.
- [ ] Review dependency vulnerabilities.
- [ ] Review media privacy controls.
- [ ] Establish production HTTPS requirements.
- [ ] Establish security audit procedures.

#### Reliability

- [ ] Validate service restart behaviour.
- [ ] Validate dependency outage handling.
- [ ] Validate AI inference failure handling.
- [ ] Validate speech service failure handling.
- [ ] Validate Home Assistant independence.
- [ ] Validate graceful shutdown.
- [ ] Validate resource cleanup.
- [ ] Establish resource utilization baselines.
- [ ] Establish backup procedures.
- [ ] Perform backup restoration exercises.
