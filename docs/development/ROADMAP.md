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
- Deliver a headless local voice assistant with an optional tablet or desktop interface.
- Run wake word detection on the satellite and keep household media private.
- Learn to curate consented datasets, train, evaluate and deploy local models.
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

| Attribute                  | Value                                                   |
| -------------------------- | ------------------------------------------------------- |
| Current phase              | Phase 17 — Production hardening and home lab deployment |
| Current milestone          | M9 — Linux home lab readiness                           |
| Overall status             | In Progress                                             |
| Development environment    | Windows / Docker Desktop                                |
| Production target          | Linux home lab                                          |
| Initial device integration | Leviton                                                 |
| Initial satellite          | Paired workstation browser                              |
| Last reviewed              | 2026-12-24                                              |

See the [local development guide](README.md) for setup and validation. Unchecked tasks may have partial implementations awaiting verification.

## 4. Milestone Overview

| Milestone | Description                         | Required phases | Status      |
| --------- | ----------------------------------- | --------------- | ----------- |
| M0        | Stable development foundation       | 0–1             | Complete    |
| M1        | Operational home automation         | 2–3             | Complete    |
| M2        | Local AI and speech infrastructure  | 4–5             | Complete    |
| M3        | Secure conversational agent         | 6–7             | Complete    |
| M4        | Voice-controlled lighting MVP       | 8–9             | Complete    |
| M5        | Hands-free Docker browser satellite | 9.1–11          | Complete    |
| M6        | Room-aware satellites and memory    | 12–13           | Complete    |
| M7        | Local model development             | 14–15           | Complete    |
| M8        | Optional local vision               | 16              | Deferred    |
| M9        | Linux home lab readiness            | 17              | Not Started |
| M10       | Expanded household ecosystem        | 18–20           | Deferred    |

Phase 17.1 is optional and does not gate M9 or subsequent phases.

## 5. Phase Overview

| Phase | Description                                             | Status      |
| ----: | ------------------------------------------------------- | ----------- |
|     0 | Repository bootstrap and engineering foundation         | Complete    |
|     1 | Local container infrastructure                          | Complete    |
|     2 | Home Assistant deployment                               | Complete    |
|     3 | Leviton device integration                              | Complete    |
|     4 | Ollama and local AI integration                         | Complete    |
|     5 | Local speech processing infrastructure                  | Complete    |
|     6 | Assistant API foundation                                | Complete    |
|     7 | Agent orchestration and secure device tools             | Complete    |
|     8 | Optional Assistant Web                                  | Complete    |
|   8.1 | Client authentication and automated provisioning        | Complete    |
|   8.2 | Local Home Assistant MCP integration and tool discovery | Complete    |
|   8.3 | Interactive satellite chat and shared agent commands    | Complete    |
|     9 | Browser push-to-talk voice interaction                  | Complete    |
|   9.1 | Local MCP discovery and tool selection                  | Complete    |
|    10 | Wake word and hands-free operation                      | Complete    |
|    11 | Docker browser satellite deployment                     | Complete    |
|    12 | Multiple satellites and access control                  | Complete    |
|    13 | Conversation history, preferences and memory            | Complete    |
|    14 | Private recording and dataset management                | Cancelled   |
|    15 | Model customization, training and evaluation            | Complete    |
|    16 | Multimodal vision capabilities                          | Deferred    |
|    17 | Production hardening and home lab deployment            | Not Started |
|  17.1 | Optional encryption for Home Assistant transport        | Deferred    |
|    18 | Google Nest integration                                 | Deferred    |
|    19 | UniFi integration                                       | Deferred    |
|    20 | Advanced household intelligence                         | Deferred    |

### Planning decisions (2026-12-23)

Phases 8 through 9.1 are complete. The isolated agent read passed against local Home Assistant. Phase 8.3 establishes the shared agent path with an interactive terminal client. Phase 9 added browser speech to that path. Phase 9.1 consolidated the Docker API and enabled scoped local model selection. Phase 10 verified foreground browser detection. On 2026-12-23 the operator selected Docker browser deployment for Phase 11 and skipped hardware-specific work pending a device decision. Phase 12 verified concurrent authenticated clients. Phase 13 is complete with authenticated history, memory and preferences active locally. The operator skipped Phase 14 and completed Phase 15 with synthetic evaluations. The operator skipped Phase 16 for now. Phase 17 is next and has not started. Production hardening and deployment share Phase 17. Nest, UniFi and advanced household intelligence remain deferred pending separate approval. Keep Nest documentation-only.

- [Assistant and Home Assistant responsibilities](../adr/0011-assistant-independence.md)
- [Headless satellite and optional clients](../adr/0012-headless-satellite.md)
- [Audio privacy and retention](../adr/0013-audio-privacy.md)
- [Model development lifecycle](../adr/0014-model-lifecycle.md)
- [Client identity and provisioning](../adr/0015-client-provisioning.md)
- [Isolated local MCP verification](../adr/0016-local-home-assistant-mcp.md)
- [Shared satellite turns and grants](../adr/0018-satellite-turns.md)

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

**Deployment follow-up.** Live HAOS access remains unverified. Before relying on household state, run the [host API check](api.md) against the independent VM with a [trusted home LAN origin](../adr/0017-trusted-home-network.md), separate credentials and an explicitly approved light.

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

## Phase 8 — Optional Assistant Web

**Status:** Complete

**Milestone:** M4

**Dependencies:** Phase 6

### Objective

Provide optional tablet and desktop chat, diagnostics and media checks. Phase 9 can proceed independently of browser review.

### Deliverables

#### Application Foundation

- [x] Establish application layout.
- [x] Establish React Router navigation.
- [x] Establish dashboard layout.
- [x] Establish fullscreen satellite layout.
- [x] Establish settings layout.
- [x] Establish API client contracts.
- Client authentication moved to Phase 8.1. Keep browser access limited to local chat and diagnostics.
- [x] Establish connection state management.
- [x] Establish application error handling.
- [x] Establish accessible interface conventions.

#### Initial Routes

- [x] `/`
- [x] `/assistant`
- [x] `/satellite`
- [x] `/settings`
- [x] `/settings/media`
- [x] `/admin/diagnostics`

#### Conversational Interface

- [x] Implement text input.
- [x] Implement conversational transcripts.
- [x] Implement streaming response rendering.
- [x] Implement cancellation.
- [x] Implement connection recovery.
- [x] Implement processing indicators.
- [x] Implement error presentation.

#### Media Device Management

- [x] Enumerate available microphones.
- [x] Enumerate available speakers where supported.
- [x] Enumerate available cameras.
- [x] Implement device selection.
- [x] Implement microphone permission handling.
- [x] Implement camera permission handling.
- [x] Implement microphone testing.
- [x] Implement audio playback testing.
- [x] Implement visible media activation indicators.
- [x] Implement media resource cleanup.

#### Testing

- [x] Establish React component tests.
- [x] Establish mocked API tests.
- [x] Establish Playwright navigation tests.
- [x] Establish simulated media permission tests.
- [x] Establish connection failure tests.

### Validation on 2026-12-21

All 11 uncached Nx lint, typecheck and build tasks, three API TypeScript checks, 155 Vitest tests and 15 Playwright cases passed. Chromium, Firefox and WebKit exercised navigation, simulated media permissions, camera cleanup and offline recovery. A synthetic local chat request through the rebuilt Compose web proxy returned HTTP 200 with streaming deltas and a completion event.

Model diagnostics follow-up on 2026-12-21: raised the local inference deadline to 180 seconds, added background warm-up and requested 30 minutes of idle residency. Diagnostics distinguish installed model availability from runtime readiness. After rebuilding the API and web app, startup warm-up took 24.49 seconds. A synthetic authenticated streaming request completed in 549 ms on the warm model. Ollama reported full GPU placement. All 171 Vitest tests, 11 uncached Nx tasks, three API TypeScript checks and 18 simulated Playwright cases passed. These timings are individual workstation observations.

Final [browser satellite](README.md#browser-satellite) validation passed all 21 Playwright cases across Chromium, Firefox and WebKit, including fullscreen transitions where supported, simulated microphone levels, speaker selection, camera cleanup and pairing. Physical devices were not activated. Verify synthesis and opt-in workstation hardware during Phase 9.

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

Review the optional tablet or desktop interface, including fullscreen chat and explicit media checks. Phase 8.1 owns browser authentication.

---

## Phase 8.1 — Client authentication and automated provisioning

**Status:** Complete

**Milestone:** M4

**Dependencies:** Phases 5–7. Browser session integration uses Phase 8.

### Objective

Provision an independent workstation identity during platform startup without manual secret generation or a database. See [ADR-0015](../adr/0015-client-provisioning.md).

### Deliverables

- [x] Define the client identity contract and authenticate a scoped workstation key.
- [x] Generate a private credential and persist a versioned hash registry.
- [x] Implement idempotent Compose provisioning with separate named volumes and platform startup integration.
- [x] Implement explicit rotation and revocation. Document recovery from partial state.
- [x] Enforce per-operation chat, diagnostics and speech permissions across the API and update local callers.
- [x] Deliver credentials to the native Windows client through protected local storage.
- [x] Establish one-time browser pairing, expiring sessions and logout without exposing satellite or household keys.
- [x] Verify restart, rebuild, recovery, cross-client denial and secret exclusion from logs.

### Acceptance Criteria

One platform start provisions a usable client. Restart and refresh preserve its identity. Missing or mismatched state fails safely. Rotation invalidates the prior key and revocation survives startup. Browser sessions cannot invoke household tools. Liveness remains independent of credentials.

### Validation on 2026-12-21

All 161 Vitest tests, 11 uncached Nx tasks, three API TypeScript checks, script lint and simulated platform lifecycle checks passed. Tests cover scope denial, missing and mismatched state, recovery, ticket replay, expiry, cross-origin denial, logout and sanitized request logging.

All 18 Playwright scenarios passed. Separate live pairing, reload and sign-out checks passed through the Compose web proxy in Chromium, Firefox and WebKit. The isolated API and web stack reused its named volumes after rebuild and recreation. A temporary Windows installation passed repeat delivery and user-only ACL checks. The same key authenticated after API recreation. Rotation rejected the previous key, reinstallation restored access and revocation survived another provisioning run.

The [workstation deployment](../deployment/README.md#workstation-identity) was subsequently refreshed. The provisioner completed successfully, liveness remained public and protected routes rejected anonymous requests. A paired browser completed a live local chat. Final checks passed all 171 Vitest tests, 11 Nx tasks, three API TypeScript checks and 21 Playwright cases. Windows PowerShell was tested. PowerShell Core remains unverified.

### Completion Gate

Demonstrate authenticated workstation and browser flows, lifecycle recovery and negative access tests with disposable credentials before starting Phase 9.

---

## Phase 8.2 — Local Home Assistant MCP integration and tool discovery

**Status:** Complete

**Milestone:** M4

**Dependencies:** Phases 3, 6, 7 and 8.1

### Objective

Let an authenticated satellite send a household request to the custom agent through the Assistant API. The agent uses a server-side Model Context Protocol (MCP) client to query the local Home Assistant OS VM. Start with a read of one approved Leviton light. Keep the existing deterministic lighting writer and state verification available.

### Prerequisites and decisions

The Compose API currently has no LAN route to HAOS. Workstation credentials currently grant no household access. Use the host-run API with [direct LAN HTTP](../adr/0017-trusted-home-network.md) and the approved temporary single-light grant. Review the live catalog before enabling a tool. Permanent satellite grants require separate approval.

### Deliverables

- [x] Evaluate the official TypeScript SDK with a [local stdio exercise](mcp.md) covering tool creation, discovery, simulated state reads and denials.
- [x] Define the MCP light reader boundary, typed connection settings and authenticated loopback HTTP transport. Keep credentials server-side and the provider disabled by default.
- [x] Verify the existing agent and reader guard against a temporary HTTP lamp server. Reject unauthorized callers and unapproved targets before discovery.
- [x] Bind a reviewed Home Assistant tool contract and protected credential source to the API after connection approval. The practice tool is specific to the simulator.
- [x] Configure the Home Assistant MCP main endpoint for read-only Device control, exposing only the approved test light. Operator confirmed setup on 2026-12-21.
- [x] Verify the effective tools and returned data before enabling agent access.
- [x] Add an authenticated satellite request path to the agent. Require a revocable household read grant distinct from chat, speech, browser sessions and write access.
- [x] Discover tools and validate schemas, arguments and results. Map reviewed tools to stable Phase 7 operations. Deny new or changed tools, broad household context, administrative actions and unapproved targets.
- [x] Bound discovery, response sizes, retries and execution time. Support cancellation, reconnect and shutdown. Revalidate tools after reconnect and record sanitized audit outcomes.
- [x] Evaluate MCP lighting writes in simulation against Phase 7 policy and independent state verification. Keep live MCP writes disabled pending separate approval. Never replay uncertain actions through another provider.
- [x] Test with a simulated satellite, MCP server and Home Assistant. Cover malformed responses, changed schemas, revoked grants, denied targets, timeouts and outages. Document setup, troubleshooting and rollback.

### Validation on 2026-12-21

The stdio and [HTTP exercises](mcp.md#7-switch-to-streamable-http) passed discovery, read and expected denial checks. The TypeScript client and server packages are pinned to 2.6.0 with Zod 4.6.7. The HTTP test injected the reader into a temporary NestJS agent using the existing reader policy. Repeated reads rediscovered the tool. Invalid credentials, unapproved targets, cancelled requests and oversized replies were rejected.

All 188 Vitest tests, 11 uncached Nx tasks and three API TypeScript checks passed. The simulated satellite used the workstation verifier with a test-only grant. Chat-only, revoked and denied requests made zero MCP calls. Deadline, shutdown, cancellation and outage checks passed. Chat continued after the simulated MCP server stopped. In-memory write tests distinguished acknowledged, verified and uncertain results without replay. Keep Phase 7 REST for lighting commands and independent verification in Phase 9. Live MCP writes remain disabled.

### Validation on 2026-12-22

The operator approved a temporary read grant and initially selected a local SSH tunnel for one identified Leviton dimmer on HAOS 18.4 with Core 2026.12.3. Keep the entity ID in local settings only. The offline launcher checks passed, including rejection of an incorrect fingerprint. The simulated catalog command initialized MCP and listed tools without invoking any. All 189 Vitest tests, 11 uncached Nx tasks and three API TypeScript checks passed.

The temporary verification API now exercises a single-use, 60-second grant with the workstation verifier. The HTTP suite passed replay, expiry, registry rotation, revocation and unrelated-operation denials. The guard is limited to the isolated simulator and live verifier. The [Core contract review](mcp.md#core-2026123-review) identified partial matching and ambiguous identity in live context results.

The operator subsequently approved [direct HTTP on the trusted home LAN](mcp.md#11-inspect-the-catalog-over-the-trusted-home-lan). SSH and encryption are no longer prerequisites. The host resolved the configured name to private IPv4. Anonymous REST and MCP GET requests returned 401 and 405 respectively. These checks did not authenticate or call tools.

After the LAN change, 207 Vitest tests, three TypeScript checks and 11 uncached Nx tasks passed. The simulated catalog CLI listed tools without invoking any. Coverage includes public address rejection, private address resolution, interrupted DNS and WebSocket connections and redirect refusal.

**Live verification passed.** The operator supplied a private credential file and authorized one dimmer. Authenticated discovery returned four read-only tools. Only the reviewed filtered context tool was called. A simulated satellite authenticated to a temporary loopback NestJS API. Its single-use grant authorized one agent state query. The result contained one light matching the approved REST name and state. No writes were issued. The verifier had no writer or model and did not change HAOS or manual controls. The temporary API closed and its grant was revoked. No household data is recorded here.

The [opt-in live check](mcp.md#12-run-a-single-authorized-live-read) passed separately from 216 deterministic Vitest tests, three API TypeScript checks and 11 uncached Nx tasks. Phase 9 must retain single-light exposure, scoped verification and separate grants. Keep REST for deterministic commands. Live MCP writes, permanent satellite grants and Compose LAN access remain disabled. Encryption is optional under Phase 17.1.

### Acceptance Criteria

An authorized simulated satellite can ask the agent for an approved light state without a browser, internet access or an LLM. The answer matches the MCP result. A chat-only client, revoked satellite or denied target causes zero household tool calls. A failed read reports that state is unknown. General chat and manual Home Assistant controls continue during MCP outages.

### Completion Gate

Pass deterministic tests and record an explicitly authorized read-only check through the agent against local HAOS. Compare the result with Home Assistant state and confirm no writes occurred. Record the selected command provider and any restrictions for Phase 9.

---

## Phase 8.3 — Interactive satellite chat and shared agent commands

**Status:** Complete

**Milestone:** M4

**Dependencies:** Phases 6, 7, 8.1 and 8.2

### Objective

Run a terminal conversation on the workstation with the browser closed. A typed turn and a future voice transcript use the same authenticated Assistant API contract. The backend owns routing, context, authorization, execution, verification and audit. Keep microphone capture and speech playback in Phase 9.

### Decisions and prerequisites

Reuse the [workstation identity](../adr/0015-client-provisioning.md), [lighting policy](../adr/0010-agent-lighting-policy.md) and [verified MCP read](mcp.md#12-run-a-single-authorized-live-read). The Phase 8.2 grant expired. The operator initially approved persistent read access for one dimmer and later authorized power and brightness for that same light. Expanding exposure, changing Compose isolation and physical write tests require separate approval. Start with a host-run API on the [trusted home LAN](../adr/0017-trusted-home-network.md). The operator subsequently approved opt-in light reads for paired local browsers under [ADR-0018](../adr/0018-satellite-turns.md).

### Deliverables

- [x] Add an interactive terminal client with a documented launch command, cancellation, clear failures and session reset. Reuse the provisioned satellite credential and keep Home Assistant credentials on the backend.
- [x] Define a shared text turn and result contract for terminal and voice clients. Support general chat through Ollama and deterministic household requests without an LLM. Update OpenAPI and the developer runbook.
- [x] Register the reviewed MCP reader in the host API behind explicit configuration. Replace the temporary verifier with revocable per-satellite read and write grants, disabled by default. Recheck identity, grant and exact target on every turn.
- [x] Let “List lights” return only approved lights with friendly names. Resolve names from Home Assistant for allowlisted IDs and distinguish configured inventory from live state. Keep the single-light MCP exposure restriction until a broader contract is reviewed.
- [x] Resolve names, aliases and follow-ups such as “Is it on?” within a bounded, client-specific session. Ask for clarification on ambiguous or stale references. Clear references on reset, expiry or revocation. Validate any model-proposed tool and arguments before execution.
- [x] Map state questions to filtered MCP reads. Route separately authorized power and brightness commands through the Phase 7 REST writer and independent state verification. Preserve confirmation policy and never replay uncertain actions. Keep MCP writes disabled.
- [x] Test chat-only clients, revoked grants, ambiguous and denied targets, cross-session isolation, malformed tool results, provider outages and cancellation. Verify zero unauthorized device calls and sanitized audit outcomes.

### Validation on 2026-12-22

The [terminal demo](satellite.md#terminal-demo) passed using the built host API and the provisioned workstation credential. Launch with `pnpm satellite:host` and `pnpm satellite:chat` in separate terminals. The list returned one approved friendly name. Follow-up and alias queries returned a filtered MCP state matching REST. After reset, an ambiguous reference prompted clarification. The demo API stopped after verification. The initial demo used only the read grant. No physical writes were issued.

All 220 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. Simulated tests covered verified power, uncertain brightness without replay, revoked grants during lookup, session isolation, expiry, cancellation, browser denial and continued chat during a home outage. The local Ollama listener was unavailable. General chat was verified with a simulated provider. Configure a reachable local model before the Phase 9 live conversational test.

### Browser follow-up on 2026-12-22

- [x] Route paired browser inventory and state questions through the read-only host satellite service. Preserve Docker chat streaming and reject browser writes by default.

Refreshed API and web containers. A live headless Edge session paired on the satellite page, listed the approved light, checked state, cleared the conversation, confirmed clarification and signed out. The browser made zero inference requests during this sequence. All 223 Vitest tests, three compiler checks, script lint and 11 uncached Nx tasks passed. Browser reads require a running host API and [explicit host opt-in](satellite.md#paired-browser-satellite).

### Authorized lighting controls on 2026-12-22

- [x] Enable [power and brightness](satellite.md#power-and-brightness) for the one approved dimmer through the terminal and paired browser satellites. Require separate grants and the shared Phase 7 REST policy. Keep MCP read-only.

The host was restarted with the approved configuration. The workstation reported read and write scopes. A live Edge session verified pairing, listing, state lookup, reset and sign-out. No physical commands were sent. All 229 tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. Simulated commands covered verified results, denied targets, stale pairing and uncertain execution without retry. Live physical verification remains separately opt-in.

On 2026-12-22, browser and terminal commands gained configurable state polling after a single REST write. Simulated delayed updates, brightness tolerance, transient reads, lost acknowledgements and last observed state reporting passed. All 236 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. No physical command was issued.

On 2026-12-22, lists and brightness questions gained friendly names, verified power state and optional rounded brightness. All 236 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. A temporary paired browser verified a live list and follow-up percentage query for the approved dimmer, context reset and logout without inference or device writes.

The light list now returns named readings for a scrollable browser view and one terminal line per light. All 237 tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. A paired browser verified the single live reading and searched 60 simulated dimmers. The list scrolled without horizontal overflow at 375 and 1280 pixels. The one-light MCP grant remains unchanged.

Phase 9 reuses [the turn contract](api.md#satellite-turns) under [ADR-0018](../adr/0018-satellite-turns.md). Keep the one-light restriction, separate writer authorization and existing Compose isolation.

### Acceptance Criteria

With simulated devices, demonstrate “List lights”, “Is the desk light on?”, “Turn it on” and “Dim it to 50 percent” in one session. Only a writer may change state. With read-only access, a write is denied before execution. A failed state lookup reports unknown and general chat remains available during Home Assistant outages.

### Completion Gate

Record deterministic results and a repeatable terminal demo including the launch command and a separately authorized read of an approved light compared with Home Assistant. Demonstrate verified and uncertain writes in simulation. Document grant provisioning, revocation, rollback and the shared turn interface Phase 9 will use.

---

## Phase 9 — Browser push-to-talk voice interaction

**Status:** Complete

**Milestone:** M4

**Dependencies:** Phases 5, 6, 7, 8.1, 8.2 and 8.3

### Objective

Start with the paired browser on the workstation. Keep general conversation independent of Home Assistant. The operator deferred headless packaging and runtime selection to Phase 11. Raspberry Pi is a candidate and may require a custom client.

### Deliverables

- [x] Prototype browser capture and playback with the existing React client. Document the local transport, permissions and privacy boundaries.
- [x] Verify Piper through the API and resolve the synthesis failure observed during Phase 8.
- [x] Evaluate native Assist intents and reuse of existing Wyoming services against ADR-0011. Document any network or authorization changes for approval before enabling them.
- [x] Select system audio devices, expose push-to-talk and mute, and show listening, processing, speaking and failure states in the browser.
- [x] Reuse Phase 8.3 browser pairing and existing household grants. Verify speech permissions independently of household read and write permissions.
- [x] Validate format, duration and size of utterances. Bound buffers, transfer and playback. Cancel across capture, inference and playback and release devices on failure or exit.
- [x] Transcribe with local Whisper, submit the transcript through the existing Phase 8.3 browser routing and speak the result with Piper. Keep tool selection and execution in the shared backend.
- [x] Share deterministic phrase aliases, parameter normalization and ambiguity handling across terminal, browser and voice. Validate and reload custom templates without changing grants.
- [x] Verify equivalent typed and spoken requests use the same target resolution, MCP reads, REST commands, authorization, verification and audit. Voice recognition alone grants no permissions.
- [x] Exercise synthetic audio, denied actions, disconnection, unavailable providers and cancellation with simulated devices. Measure activation-to-response latency by stage.
- [x] Record separately authorized microphone, speaker and Leviton checks with the permitted entity and operation.

### Speech baseline on 2026-12-22

Piper synthesized audio even when diagnostics reported it unavailable. The 95,168-byte voice catalog exceeded the 16 KiB event metadata limit. Discovery now allows 128 KiB for info events only. After rebuilding the API, [the speech check](../../scripts/test-speech.mjs) verified both readiness flags, transcription, synthesis and input limits. One run measured 527 ms for transcription and 4,326 ms and 2,802 ms for the two synthesis requests, excluding playback. All 241 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks passed.

The Compose API transcribed the synthetic fixture and returned 16 kHz mono PCM for short and multi-sentence replies. The host API on port 3100 reported both services unavailable. Docker keeps Wyoming internal under [ADR-0007](../adr/0007-local-speech.md). The existing loopback Compose proxy on port 4200 can handle authenticated speech using the Compose workstation key. The host workstation key remains separate for Phase 8.3 turns. No network or credential changes were made.

HTTP tests confirmed that household grants alone cannot transcribe or synthesize, that each speech scope works independently and that submitting a transcript with speech and chat permissions cannot read or write lights. Headless runtime selection remains deferred to Phase 11. No microphone, speaker or physical lighting checks were performed.

### Browser prototype on 2026-12-22

The operator approved [per-session speech access](../adr/0015-client-provisioning.md) and automatic submission after a natural pause. [Browser setup](README.md#browser-satellite) covers capture, cancellation, permissions and spoken replies. A temporary paired Edge browser submitted one synthetic utterance automatically through local Whisper, received a simulated chat reply and played Piper audio into a silent output. Cancellation, microphone release, denial and sign-out passed. No physical devices were operated. Tests covered a simulated lighting transcript routed once and a late transcript discarded after cancellation. All 243 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. Hardware, offline operation and full voice acceptance remain open.

Browser voice now detects approximately one second of silence after sustained input. One activation captures one utterance. The 30-second safety limit discards unfinished audio. Local inference summarizes replies of 250 characters or more for playback only. The browser remembers the spoken reply setting. “List all lights” now routes to the same deterministic inventory as “List lights”. All 246 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks passed. An Edge test with synthetic microphone input verified pause-triggered Whisper transcription, one simulated chat turn and automatic silent Piper playback. A separate paired Edge check verified one live inventory read with spoken replies off and zero model calls for that read. With playback enabled, local Ollama summarized a synthetic long answer and Piper synthesized the short result. No physical command was sent.

### Shared lighting phrases on 2026-12-22

[Command aliases](../infrastructure/configuration.md#command-aliases) extend the shared grammar for six lighting intents. The host independently checks original requests and rejects stale catalog revisions. Tests covered written and spoken percentages, ambiguous matches, denied writes, invalid templates, atomic reload and browser routing. All 270 Vitest tests, three API compiler checks, script lint, example validation and 11 uncached Nx tasks passed. A paired Edge session verified the catalog and three live inventory variations with zero model calls and no physical writes. Local model classification for unfamiliar phrasing remains a future enhancement subject to separate policy review.

### Short command recognition on 2026-12-22

The operator reported four distinct mishearings of `List lights`. A voice-only correction maps those exact variants to the read-only inventory request and displays the original transcript. Typed input and unrelated phrases retain their normal routing. In an Edge check using synthetic capture and mocked endpoints, all four transcripts produced one inventory read each, with no inference calls or writes. All 279 Vitest tests, 11 uncached Nx tasks, three API compiler checks and script lint passed.

The [speech evaluation](README.md#local-speech) now includes optional short phrases, sound-alike controls and silence variations. On nine identical synthetic inventory clips, tiny-int8 matched seven with median transcription latency of 426 ms. Unprompted small.en matched six at 2,277 ms. The larger model misheard all three variants of the shortest request. One Tiny hint changed `List flights` to `List lights` and was rejected. The prompted small.en API run matched 12 of 15 phrases but missed all three short requests. The workstation was restored to cached-only tiny-int8 without a prompt. Compose validation and the standard speech check passed after restoration. Recognition of the operator's own speech remains unverified.

The browser now plays a 110 ms cue on the selected speaker after microphone access succeeds. A muted Edge test with simulated input confirmed that recording begins after the cue ends. Tests covered denial, late permission and cancellation during the cue. All 282 Vitest tests and the web lint, typecheck and build tasks passed. Physical speaker volume remains untested.

### Configured language on 2026-12-22

Whisper requests and model instructions now use WHISPER_LANGUAGE. The API rejects conflicting transcript language tags and incompatible writing systems before forwarding transcripts, model text or playback input. Languages sharing a script can still be confused. Seven exact voice-only inventory corrections cover observed variants.

All 295 Vitest tests passed. Eleven uncached Nx tasks, three API compiler checks, script lint and the standard Compose speech check passed. Web lint, typecheck and build passed again after the last correction. With English configured, live Japanese playback input returned 422 and an incompatible model reply returned 502. In a muted Edge rerun, three synthetic ?Show all lights? samples produced three verified list commands against a simulated endpoint. Real microphone accuracy remains unverified.

### GPU speech validation on 2026-12-22

The operator approved NVIDIA acceleration for both Wyoming engines under [ADR-0007](../adr/0007-local-speech.md). Both GPU images built and ran healthy on the RTX 5080 Laptop with cached tiny-int8 and lessac-low. Compose validation, platform command checks with and without the marker, synthetic speech tests and runtime CUDA library checks passed. A CPU sample took 471 ms for transcription and 2,823 and 3,103 ms for synthesis. Three warm GPU runs had medians of 274, 88 and 147 ms respectively. First GPU transcription and synthesis took 13.3 and 15.4 seconds. These are synthetic workstation measurements. Concurrent inference under memory pressure and physical microphone quality remain unverified.

### English GPU model comparison on 2026-12-22

The workstation now selects medium.en in the ignored .env. The portable default remains tiny-int8. Two Piper renditions of each of six phrases with three silence patterns produced 36 identical inputs per model. Before alias correction, Tiny matched 22/36 and Medium matched 32/36 ignoring case and punctuation. Median warm API transcription rose from 210 to 266 ms. Medium matched 6/6 each for "List lights" and "Show all lights" versus 1/6 each for Tiny. Medium missed one "List all lights" and three "List flights" samples. Neither model transcribed the flights control as a lighting command. Synthetic checks do not establish real microphone accuracy. No transcripts were submitted to tools.

The operator subsequently confirmed that browser microphone recognition worked very well with medium.en on the GPU. This was a qualitative check. Speaker playback and physical device operations require separate confirmation.

### Acceptance results on 2026-12-22

The operator confirmed microphone recognition, audible replies and manual wall control with the custom assistant offline. The operator separately approved a read, a single 50% command and restoration to off for the one scoped Leviton entry dimmer. Home Assistant exposed no earlier brightness while off. The operator accepted that the next power-on might recall 50%. The temporary paired browser used synthetic input and silent output, then signed out. No further hardware approval is implied.

| Browser scenario                    | Capture to upload | Transcript ready | Agent result | Playback started |
| ----------------------------------- | ----------------: | ---------------: | -----------: | ---------------: |
| Spoken inventory and state via MCP  |            2.49 s |           2.96 s |       3.04 s |           3.78 s |
| Spoken power and level request      |            4.19 s |           4.84 s |       5.22 s |           6.05 s |
| General question with local summary |            2.89 s |           3.39 s |      29.34 s |          30.21 s |

Times are cumulative from activation and include the natural pause. Both lighting turns blocked inference. The inventory reported off, matching Home Assistant. The single brightness command returned verified and a separate Home Assistant read confirmed on at 128/255. After checking for intervening changes, the browser restored off and an independent read confirmed off. Simulated tests rejected unapproved and ambiguous targets with zero writes. Equivalent requests produced matching scoped arguments and audit outcomes.

For the general question the test blocked external browser traffic and household endpoints. The API, Ollama and Wyoming networks were internal. Local Whisper, chat, summary and Piper completed without a household tool. Isolation was applied at the application boundary. The workstation stayed connected and HAOS stayed running. Edge confirmed capture tracks ended before playback and cancellation closed the audio context. Audio buffers are transient and test clips were removed.

[ADR-0011](../adr/0011-assistant-independence.md) records the native Assist comparison and Wyoming reuse decision. All 301 Vitest tests, 11 uncached Nx tasks, three API compiler checks and script lint passed. Real browser checks used Edge. The first spoken inventory attempt yielded "List of Lights" and was blocked by the test guard. This exact voice-only inventory correction is now covered.

### MVP Acceptance Scenario

In the paired browser, activate push-to-talk and ask “Is the kitchen light on?” Use the name of the approved test light. Confirm the custom agent reads its state through local MCP and speaks the same state shown in Home Assistant.

With separate write authorization, say “Turn on the kitchen lights and dim them to fifty percent.” Use only the approved test light. Confirm the spoken result against Home Assistant state. Repeat with a denied target in simulation and verify zero writes.

With Home Assistant unavailable, ask “Why is the sky blue?” and verify a local spoken answer without invoking home tools.

### Acceptance Criteria

With internet disconnected, the paired browser speaks a general answer even when Home Assistant is offline. Approved lighting works without an LLM. Denied, failed and unverified actions produce accurate feedback. No raw audio remains after a turn. Manual Home Assistant controls remain usable during assistant outages.

### Completion Gate

Demonstrate the spoken MCP read, separately authorized lighting command and independent general conversation. Record latency and opt-in hardware results and pass deterministic tests.

---

## Phase 9.1 — Local MCP discovery and tool selection

**Status:** Complete

**Milestone:** M5

**Dependencies:** Phase 9

### Deliverables

- [x] Record the local-first provider policy and compare the official and community integrations.
- [x] Refresh discovery for independent providers and filter by reviewed schemas, operations and caller grants.
- [x] Use local Ollama tool calling for ambiguous lighting questions with deterministic shortcuts and verified execution.
- [x] Test the failure paths, provider isolation, natural phrasing, revocation and offline operation. Remove duplicate implementations only after parity.

### Validation on 2026-12-22

[ADR-0019](../adr/0019-local-mcp-providers.md) records the provider decision. The [MCP walkthrough](mcp.md) describes the tested limits. The initial 311 Vitest tests, three API compiler checks and 11 uncached Nx tasks passed. Tests cover provider outages, refresh, cancellation, duplicate names, drift, unsupported tools, untrusted arguments and revocation before invocation. A local Ollama evaluation chose power and brightness for two synthetic questions and declined a command and an unrelated question. With a simulated Home Assistant catalog, two questions produced two scoped reads. An unknown light and a command produced none. Those simulations accessed no physical devices.

The operator approved [one integrated Docker API](../deployment/README.md#integrated-household-api), the existing single-dimmer grants and local model selection for reads only. The separate selection endpoint was dropped. The Windows satellite API was retired. The API binds to the internal application interface and has a separate outbound bridge. Docker confirmed read-only credential and registry mounts, internal inference and speech networks and one loopback web port. Existing deterministic shortcuts and verified REST writes remain necessary. No live writes were requested or performed.

After restart, all five application services passed health checks. An initial terminal inventory check reported unknown state during startup. A later terminal check and a temporary paired browser both returned the same off state for the approved dimmer. Natural questions selected power and brightness independently. A muted synthetic speech turn produced a verified state read and Piper playback after microphone release. GPU speech and platform command checks passed. The live browser checks blocked external browser traffic. The workstation stayed online. Simulated provider and inference checks ran without external services.

Final validation passed all 317 Vitest tests, three API compiler checks, script lint and 11 uncached Nx tasks. Coverage includes separate registry revocation, rejected model arguments, extra prose, multiple tool calls and incomplete responses.

### Acceptance criteria

Essential operations require no external account, subscription or internet connection. Local identities are required. Unknown tools, drift, ambiguous targets and unsupported model calls fail closed. Model selection cannot initiate a write. Verify with simulated providers and separately approved live reads. Preserve independent chat, physical controls and the read-only MCP boundary.

---

## Phase 10 — Wake word and hands-free operation

**Status:** Complete

**Milestone:** M5

**Dependencies:** Phase 9.1

### Objective

Enable hands-free use on visible, speech-enabled workstation pages with browser microphone permission.

### Deliverables

- [x] Evaluate openWakeWord locally with synthetic positive, negative and noisy fixtures. Measure false accepts, missed activations and latency.
- [x] Implement local detection, voice activity detection, silence cutoff, bounded listening and a volatile pre-roll buffer. Provide a Stop listening / Resume listening toggle with text chat available while stopped.
- [x] Indicate listening and activation, handle false triggers, and stop capture immediately on mute or disable. Test restarts and interruptions.
- [x] Verify with traffic and storage checks that idle audio stays on the satellite and is discarded.

### Browser validation on 2026-12-22

[ADR-0013](../adr/0013-audio-privacy.md) records local detection and the user-requested replacement of Talk with a listening toggle. The microphone icon beside the message field replaces the separate mute control and preserves the browser mute preference across reloads. The header speaker toggle controls all app sounds independently of capture. The 160 ms rising chime follows wake detection when sound is enabled. Two seconds of continuous silence end a spoken turn. A lower falling chime marks the end of capture or a timeout. The initial five-second speech window is unchanged. All 331 Vitest tests and the web build, lint and type checks passed, including simulated chime and mute tests. Edge verified sound toggle placement and persistence on both layouts using mocked services. Static microphone indicators replaced the loader. Edge verified readiness on desktop and mobile layouts, pending permission and denied access using simulated media. Physical chime volume remains unverified. Edge with a simulated microphone and mocked API verified the 44 px toggle, keyboard operation and reload persistence at 1280 px on Assistant and 375 px on Satellite. The [setup guide](../deployment/README.md#browser-wake-models) covers pinned weights and licensing. The user approved synthetic evaluation and requested visible instructions. On 2026-12-22 the user approved automatic startup on visible paired Assistant and Satellite pages, including reloads.

At threshold 0.5 the first synthetic run detected all six positives but also two noisy sound-alikes. At 0.97 a subsequent run detected 10/10 positive clips with zero misses and 2/18 false accepts. Both false accepts were the shortened "Jarvis" control. Five positive and nine negative Piper clips each ran clean and with seeded noise. Detection occurred 880 to 1,120 ms after clip start. The 95th percentile inference time was 7.27 ms per 80 ms frame. These small synthetic samples do not establish a household false-activation rate or real microphone accuracy.

Muted Edge with a simulated microphone, local Whisper and Piper, mocked chat and blocked household routes verified wake, cue, request, response and rearming. Idle speech and the five-second timeout caused zero transcription uploads. One activated question produced one upload. Mute and stop released tracks. Restart, device interruption and reload checks passed. Browser storage contained only the mute setting, with no session storage, IndexedDB or Cache Storage entries. Tests covered discarded late turns and the 30-second cutoff. All 324 Vitest tests, browser test typecheck and 11 uncached Nx tasks passed. The physical microphone and speakers were not exercised in this phase. Follow-up checks passed 326 Vitest tests. Edge with a simulated microphone and mocked API verified automatic startup on both pages and muted reload. Bundled headless Chromium rejected the simulated microphone with NotSupportedError.

### Acceptance Criteria

Startup requires a visible conversation page, a speech-enabled pairing, microphone permission and an unmuted browser. When enabled, only activated utterances reach the API. Mute releases the microphone and clears buffers. A wake word grants no device privileges.

### Completion Gate

The browser shows a three-dot reply bubble only after the query appears in chat. It stays visible through generation and synthesis. Manual replay was removed. Component tests cover transcript timing, cancellation, muted replies, playback start and synthesis failure. Light list visualizations replace the visible summary while retaining it for speech. All 353 Vitest tests passed, along with web lint and type checks.

Demonstrate wake, request, response, timeout and mute in an active local client. Document background tab restrictions and defer unattended operation to Phase 11. Publish measured detection results and limitations.

---

## Phase 11 — Docker browser satellite deployment

**Status:** Complete

**Milestone:** M5

**Dependencies:** Phases 9 and 10

### Objective

Use the Docker-served, paired workstation browser for now. On 2026-12-23 the operator approved this deployment target and skipped dedicated device tasks pending hardware selection. See [ADR-0012](../adr/0012-headless-satellite.md).

### Deliverables

- [x] Document [startup, upgrades, rollback, shutdown and audio recovery](../deployment/README.md#docker-browser-satellite) with local inference and foreground browser audio.
- [x] Verify the existing loopback container, API discovery, satellite entry point, audio worklet and model assets.
- **Skipped**: Select tablet or Pi hardware, OS, native adapters, custom headless package, unattended startup and cold boot tests.
- **Skipped**: Provision off-host encrypted transport and reconnect backoff. Remain on authenticated loopback until these safeguards exist.
- **Skipped**: Physical microphone disconnect and mute qualification, room acoustics, noise suppression, echo, barge-in, self-trigger, latency and device resource measurements.

### Acceptance Criteria

The existing Docker deployment serves the local browser satellite with verified wake assets. The browser handles audio and keeps the Phase 10 foreground restrictions. No dedicated hardware is required.

### Completion Gate

Docker reported web healthy. The read-only `./scripts/test-compose.ps1 -Satellite` passed on loopback, including all three pinned model digests. Phase 10 covers simulated foreground audio and mute. No physical cold boot or hardware qualification was performed.

---

## Phase 12 — Multiple satellites and access control

**Status:** Complete

**Milestone:** M6

**Dependencies:** Phase 11

### Objective

Coordinate authenticated browser profiles without sharing speech or action context. On 2026-12-23 the operator simplified satellite configuration to authentication and control. Device and area assignments stay in Home Assistant. Room routing is deferred.

### Deliverables

- [x] Implement [Home Assistant sign-in, Docker token access and revocation](satellite.md#browser-sign-in) with validated user identities and control flags under [ADR-0015](../adr/0015-client-provisioning.md).
- [x] Use the authenticated Home Assistant inventory within existing API permissions. Default to read-only. Require clarification for missing or ambiguous targets. Retain the independent single-light writer policy.
- [x] Route replies over isolated requests, bound speech concurrency to two sockets per engine, reserve turn IDs and suppress matching spoken writes within three seconds under [ADR-0018](../adr/0018-satellite-turns.md).
- [x] Simulate two rooms, concurrent speech, lost and revoked clients, lookup cancellation and reconnects. Document optional future tablet and headless use.

### Acceptance Criteria

Two paired clients operate concurrently without mixing transcripts, playback or target context. Ambiguous targets and revoked requests cause no device action.

### Completion Gate

Simulated Study and Hall clients shared a conversation UUID and received distinct inventories. Mock Wyoming sockets returned the correct transcript and audio per caller. The writer ran once across reconnect, replay and a nearby duplicate wake. Empty inventories, ambiguous aliases, unapproved entities, rotation and revocation blocked further writes. Lost responses were not retried. Simulated Home Assistant authentication covered mismatched owners and revocation. All 340 Vitest tests, nine mocked Chromium checks and uncached Nx lint, type checks and builds across five projects passed. No live devices or household credentials were used. The standalone API E2E runner was skipped because its teardown can terminate unrelated processes. The HTTP simulations ran inside Vitest.

The [spoken lighting summary](../adr/0018-satellite-turns.md#spoken-lighting-summaries) now uses separate generation instructions for verified actions and state reads. All 360 Vitest tests, lint and type checks passed. The restarted API returned HTTP 200 and its compiled bundle included the revised prompts. A local Ollama probe used five simulated results. Four drafts passed validation. The brightness read fell back to the correct state because its draft omitted the device placeholder. No physical commands or playback checks were performed.

The deployed one-light limit remains. The default stack, satellite overlays and relocated Home Assistant project passed Compose configuration validation. Simulated platform lifecycle checks passed and the backup mount still resolves to the repository backup directory. The running API has [Home Assistant sign-in](../deployment/README.md#home-assistant-satellite-sign-in) enabled. After the authorized API restart, the loopback health check returned HTTP 200. Live sign-in remains unverified outside the simulation gate. Dedicated hardware remains skipped.

---

## Phase 13 — Conversation history, preferences and memory

**Status:** Complete

**Milestone:** M6

**Dependencies:** Phases 6, 7, 9 and 12

### Objective

Enable authenticated history and explicit memories by default on storage-connected deployments, without a UI toggle, as approved on 2026-12-23. See [ADR-0020](../adr/0020-assistant-persistence.md) and the [database guide](../deployment/README.md#assistant-database).

### Deliverables

- [x] Define persistence requirements.
- [x] Select a PostgreSQL data access approach.
- [x] Deploy PostgreSQL in the application Compose project and verify it separately in a disposable fixture.
- [x] Connect the API to the optional persistent service with a restricted runtime login and verify graceful operation during outages.
- [x] Configure persistent database storage.
- [x] Establish database migrations.
- [x] Establish the first repository interface and PostgreSQL adapter for user preferences.
- [x] Add repository interfaces as audit, history and memory features are implemented.
- [x] Connect authenticated preferences to the API and browser. Derive ownership from the verified session and support reset.
- [x] Retain operator-managed satellite assignments and verify reload and revocation on restart.
- [x] Retain configured read and write allowlists and Home Assistant permissions. Verify reload without copying the registry.
- [x] Implement audit event persistence.
- [x] Save completed exchanges by default for authenticated users and keep general chat separate from internal speech summaries.
- [x] Add opt-in troubleshooting records linking each sanitized tool result before phrasing to the final agent response and spoken text by turn ID. Include verification outcome, fallback reason, timing and model and prompt versions. Restrict access by identity, exclude credentials and audio, and test expiry and deletion. Keep troubleshooting separate from training consent.
- [x] Define assistant memory semantics.
- [x] Implement explicitly retained contextual memory.
- [x] Establish retention policies.
- [x] Implement data deletion mechanisms.
- [x] Establish backup and restore procedures.
- [x] Schedule daily PostgreSQL backups with seven-archive rotation, tune autovacuum and enforce application table budgets.
- [x] Establish database integration tests.

### Progress on 2026-12-23

The operator approved the separate PostgreSQL project, pg driver and disposable tests. The first repository stores only a light-list sort choice. The [isolated test](README.md#isolated-database-test) passed on PostgreSQL 17.12. It verified migration replay and checksum rejection, two synthetic identities on a reused connection, restricted privileges, named-volume persistence after container replacement, archive transfer and restore to a new database, and deletion. The fixture was removed. Workspace lint, TypeScript, builds and all 360 Vitest tests passed. This initial test used disposable services only.

The operator approved local activation after isolated tests. The migrated PostgreSQL instance and rebuilt API are healthy. The runtime login has row security and cannot update the migration ledger. Updated tests cover bounded retention, expiry, deletion and restored records. The final workspace check passed lint, TypeScript, builds and 371 Vitest tests. Ten mocked Chromium checks passed. The live proxy returned HTTP 200 for health, advertised the profile operation and rejected an unauthenticated profile request with HTTP 403. The API E2E runner remains excluded because of its process teardown. Live account content was not inspected. Verify [Settings and data review](README.md#history-and-memory) with a signed-in user. Phase 12 assignments remain the source of satellite identity.

On 2026-12-23 the operator consolidated PostgreSQL into `home-assist`. The pre-migration dump passed checksum and isolated restore checks. The database cluster identifier matched after reusing the original volume. The restricted API connection, row security, internal network and all six service health checks passed. The previous project was retired without removing its data volume. The disposable PostgreSQL suite passed using the root Compose file.

Migration 0003 passed isolated tests for quota rejection, retention of existing archives after backup failure, seven-file rotation and restoration. The live automatic archive restored in an isolated temporary database and table counts matched. A normal vacuum and analysis completed, maintenance thresholds were confirmed and all seven services reported healthy. See [maintenance limits](../infrastructure/README.md#database-maintenance-and-capacity).

The operator approved file-backed assignments and entity grants, 30-day activity metadata and separate seven-day opt-in troubleshooting. Migration 0004 passed disposable checks for default exclusion, owner isolation, expiry, purge, deletion and archive restore. Workspace lint, type checks, builds and 372 tests passed, including simulated storage outages, configuration reload, browser controls and exclusion of internal speech summaries. The final disposable PostgreSQL run passed after Docker Desktop became available, including the check that opt-in cannot capture a turn begun before consent. The fixture was removed. Live migration and deployment are outside this validation.

### Conversation history update on 2026-12-24

The operator approved automatic retention of completed browser voice requests under the history limits. This updates the earlier Phase 9 no-archive rule without enabling Phase 14 dataset export or training. [ADR-0020](../adr/0020-assistant-persistence.md) covers grouped history, owner-only audio and per-exchange ratings. New chat rotates the conversation ID. Browser and headless voice reactions skip inference and playback. Workspace lint, type checks, both builds and 401 tests passed. Disposable PostgreSQL verified migration replay, attachment restrictions, rating overrides, cross-owner isolation, deletion, quotas and backup restoration. A fresh local backup passed archive and checksum verification. Migration 0005 was applied and the API and browser were rebuilt. No personal conversations were used in tests.

### Acceptance Criteria

Migrations reproduce the schema. Preferences survive restart. History and memory are enabled for connected, authenticated users, respect identity boundaries and can be reviewed, expired and deleted. Home Assistant remains authoritative for device state.

### Completion Gate

Verify persistence, deletion and restore with isolated PostgreSQL fixtures and demonstrate continued operation when storage is unavailable.

---

## Phase 14 — Private recording and dataset management

**Status:** Cancelled

**Milestone:** M7

Skipped by operator decision on 2026-12-23 for this household deployment. The recording and sample management workflow is no longer a prerequisite. Phase 15 uses synthetic cases. No recording or export of personal records was enabled at that time. The later Phase 13 history amendment covers voice request recordings only.

---

## Phase 15 — Model customization, training and evaluation

**Status:** Complete

**Milestone:** M7

**Dependencies:** Phases 4, 5 and 10

### Objective

Prioritize model specialization for household language, tool selection and consistent spoken responses. Keep authentication, authorization, target validation, execution and verification in the API. Deploy evaluated versions independently of live household services.

### Deliverables

- [x] Build an isolated experiment environment with versioned datasets, held-out evaluations, model licenses, configurations and hardware budgets.
- [x] Measure baseline wake word accuracy, Whisper word error rate, Piper pronunciation and latency, and Ollama tool selection and policy compliance.
- [x] Train a custom wake word. Evaluate vocabulary adaptation for Whisper and voice customization for Piper with authorized samples.
- [x] Build a Home Assistant evaluation set from synthetic cases. Cover aliases, follow-ups, brightness, group counts, missing devices, denied writes and unverified results. Hold out households, device names and paraphrases.
- [x] Repeat each simulated turn and score consistency, exact state and number preservation, correct uncertainty, naturalness and response latency against the constrained Phase 12 baseline. Block promotion on any fabricated device action, false verification, changed reading or unauthorized call.
- [x] Compare prompts, retrieval, adapter fine-tuning and quantization for local language models. Record suitability and resource costs.
- [x] Register artifacts with provenance, compatibility and evaluation results. Require manual promotion, run simulated regressions and test rollback.

### Progress on 2026-12-23

The [home-v1 baseline](README.md#phase-15-model-evaluation) passed 42 simulated turns across development and held-out homes. All 92 agent tests passed, along with targeted ESLint and API test type checks. The fixture tests deterministic policy and fallback behavior. Serving-model evaluation and deployment rollback remain open. See [ADR-0014](../adr/0014-model-lifecycle.md).

Household assistant v2 retains the [reloadable profile](../infrastructure/configuration.md#household-assistant-profile) and removes the conversational allowlist. The operator selected household controls, greetings, assistant help and saved notes. Satellite grants inform the prompt. Model-selected operations remain limited to two validated reads under ADR-0019. Account linking, playback and web search remain future extensions.

The operator approved a small isolated GPU experiment. [Three LoRA trials](model-training.md) used only synthetic data. The third candidate scored 22/24 against 11/24 for its base. The latest eight unseen selections passed. An invented temperature tool and an incorrect read choice block promotion. The API rejects the invented tool. Adapter rollback reproduced the baseline in all three trials. A repeat of v3 reproduced identical weights and all 40 responses. Workspace lint, TypeScript and builds passed. The final Vitest run passed 387 tests, including the rejected temperature tool. No serving changes, household calls or personal dataset exports were made.

The approved [1.5B comparison](model-training.md#larger-model-comparison) kept the v3 data, prompts and training settings fixed. The larger adapter passed 24/24 original selections and 11/12 fresh selections. The smaller adapter also passed 11/12 fresh selections. The larger model advertised unavailable TV controls and suggested a read for an explicit target ID. Both candidates remain blocked. Disabling the larger adapter reproduced all 40 baseline replies. Three comparison tests passed. Further capability and targeting examples, fresh evaluation and isolated serving validation remain open.

The [v4 conversation trial](model-training.md#v4-results) trained a fresh 1.5B adapter on 231 synthetic examples and compared both versions on 80 matched inputs. Exact selections improved from 43/46 to 44/46. All seven experiment tests passed and rollback restored 62/62 baseline replies. Both review runs blocked promotion. V4 still proposed a read for a raw ID, declined a valid brightness request and misstated retention and read-only capabilities. The serving model remains unchanged.

The [v5 session facts trial](model-training.md#v5-results) added server-derived lighting and retention descriptions to browser and satellite chat. Training used 299 synthetic examples. V5 passed 52/54 selections against 50/54 for v4 and reproduced 84/84 baseline replies after rollback. Both reviews blocked promotion. Compound requests, brightness paraphrases and distinctions between history and explicit notes need further evaluation. All 389 workspace tests and eight experiment tests passed, along with API type checks and targeted lint. No live deployment was performed.

### Progress on 2026-12-24

The [v6 trial](model-training.md#v6-results) trained on 367 synthetic examples. On 124 matched inputs, exact selections rose from 61/64 to 63/64 with both versions scoring 9/10 on new requests. V6 missed both compass recall cases and confused notes with history. Both reviews blocked promotion. All 11 experiment tests passed and disabling v6 restored 106/106 main evaluation replies. Serving and household devices were unchanged.

The [V7 isolated trial](model-training.md#v7-isolated-serving-and-speech-trials) completed on 2026-12-24. The deployed V6 selector scored 11/12 compared with 6/12 for Qwen3. Rollback restored all 12 baseline decisions. Both validated narration paths preserved all six results on both passes. Qwen3 invented a memory and overstated permissions. The custom wake model had more false positives than the browser baseline. Piper speed and Whisper vocabulary trials used only local synthetic speech. All candidates remain blocked from promotion. No household devices were contacted. Workspace CI passed with 390 tests, 17 offline experiment tests passed and Compose configuration validated.

After a report of truncated speech, the [short-command comparison](model-training.md#short-command-verification) improved “List lights” from 1/6 to 6/6 on paired synthetic clips. The local medium.en service now uses the tested context. Browser voice requests containing only “List” prompt a retry. All 393 workspace tests and 19 experiment tests passed. Live Wyoming checks passed on 12 synthetic inputs. Real microphone accuracy remains unverified.

### Acceptance Criteria

Reproduce at least one trained model from an approved dataset, compare it with the baseline on unseen examples and verify that model output cannot bypass tool policy. No evaluation operates household devices.

### Completion Gate

Deploy a candidate to a test satellite or isolated server, measure it and restore the previous version.

---

## Phase 16 — Multimodal vision capabilities

**Status:** Deferred

Skipped for now by operator decision on 2026-12-24. Keep camera, video and vision work out of Phase 17. Preserve the tasks below for a future decision to resume.

**Milestone:** M8

**Dependencies:** Phases 4, 6 and 8

### Objective

Enable explicit still-image interaction on a camera-equipped client. Voice-only devices remain supported.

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

Capture requires explicit permission and visible activation. Images remain local and ephemeral. Unsupported formats, unavailable models, cancellation and permission denial release resources.

### Completion Gate

Verify local analysis, failure handling and camera release with simulated inputs and a separately authorized workstation check.

---

## Phase 17 — Production hardening and home lab deployment

**Status:** Not Started

**Milestone:** M9

**Dependencies:** Phases 9–13 and each optional capability selected for deployment

### Objective

Validate continuous operation on the Linux home lab. Apply security, privacy, outage testing and observability throughout development.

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

#### Linux home lab deployment

- [ ] Document host sizing, GPU support, pinned images, named volumes, secrets, network paths and Home Assistant discovery constraints.
- [ ] Validate independent Compose startup, shutdown, upgrades and rollback on Linux. Preserve existing data and separately managed Home Assistant.
- [ ] Rehearse migration from Windows, satellite re-enrollment, encrypted backup restoration and recovery after power loss.
- [ ] Verify local operation with internet disconnected and define recovery targets and maintenance runbooks.

### Acceptance Criteria

A clean host can be provisioned from documented configuration. Core voice and automation operate without internet access. Satellite, model and API outages preserve manual control. Restore and rollback meet documented recovery targets.

### Completion Gate

Record a Linux deployment rehearsal, security review, offline test, backup restoration and rollback with sanitized evidence.

---

## Phase 17.1 — Optional encryption for Home Assistant transport

**Status:** Deferred

**Milestone:** M9

**Dependencies:** Phase 8.2. Independent of the Phase 17 completion gate.

### Objective

Offer encrypted backend connections to Home Assistant for operators who choose to migrate from trusted LAN HTTP. Remote client security requirements remain unchanged.

### Deliverables

- [ ] Configure a trusted certificate and local name for Home Assistant. Document enrollment, renewal and revocation.
- [ ] Support authenticated HTTPS for MCP and verify existing REST HTTPS and WebSocket WSS support.
- [ ] Test certificate expiry, name mismatch, untrusted issuers, redirect rejection and recovery without automatic plaintext fallback.

### Acceptance Criteria

The agent can verify an approved light over encrypted transport. Invalid certificates fail closed. Operators can explicitly restore the trusted LAN configuration.

### Completion Gate

Record a verified encrypted read, certificate rotation and rollback without disclosing household details.
