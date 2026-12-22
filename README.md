# Home Assist

A self-hosted, local-first home automation and intelligent personal assistant platform.

Home Assist combines the open-source Home Assistant ecosystem with locally hosted artificial intelligence, voice recognition, speech synthesis, computer vision, and a custom interactive assistant experience.

The platform is designed to provide an extensible alternative to commercial cloud-dependent home assistants, with an emphasis on privacy, security, reliability, interoperability, and household resilience.

The architecture below describes the intended system. Follow the [development guide](docs/development/README.md) to run the workspace and the [roadmap](docs/development/ROADMAP.md#33-current-focus) for verified progress.

## Initial goal

With the browser closed, press to talk on a Windows workstation and ask Home Assist to dim an approved light. The satellite should speak the verified outcome. General questions should still receive local spoken answers when Home Assistant is unavailable. See the [MVP acceptance scenario](docs/development/ROADMAP.md#mvp-acceptance-scenario).

## Objectives

- Provide a centralized platform for home automation and device management.
- Develop a custom conversational assistant powered by locally hosted language models.
- Support natural language interaction through voice, text, and vision.
- Minimize dependency on external cloud services.
- Maintain household automation capabilities during internet outages.
- Support multiple distributed assistant satellites throughout the home.
- Integrate existing consumer smart home devices through standardized interfaces.
- Provide a consistent development and deployment experience using containers.
- Enable migration from a local development workstation to dedicated home lab infrastructure.
- Maintain ownership and control of household data.

## Architectural Principles

| Principle          | Description                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| Local-first        | Prefer local processing, storage, and device communication wherever practical.                      |
| Privacy by design  | Minimize collection, retention, and external transmission of household data.                        |
| Security by design | Enforce authentication, authorization, least privilege, and validated device interactions.          |
| Modularity         | Maintain clearly defined boundaries between applications, domains, and infrastructure.              |
| Interoperability   | Prefer open standards and established open-source protocols.                                        |
| Resilience         | Ensure essential home automation remains operational when optional services fail.                   |
| Portability        | Support local development and dedicated home lab deployment without application redesign.           |
| Extensibility      | Allow new devices, AI models, providers, and satellites to be introduced independently.             |
| Maintainability    | Prefer established technologies and straightforward operational models over unnecessary complexity. |

## System Architecture

Home Assistant provides the underlying home automation and device abstraction layer. The custom Home Assist platform provides conversational intelligence, agent orchestration, media processing, and user-facing experiences.

```mermaid
flowchart TD
    Client["Headless voice satellite"]
    Web["Optional tablet or desktop UI"]
    API["Assistant API"]
    Agent["Agent Orchestration"]
    Policy["Authorization and Tool Policies"]
    HA["Home Assistant"]
    Ollama["Ollama"]
    STT["Whisper"]
    TTS["Piper"]
    Wake["Wake Word Detection"]
    DB["PostgreSQL"]

    Client <-->|Authenticated session| API
    Web <-->|Chat and diagnostics| API
    API --> Agent
    Agent --> Policy
    Agent --> Ollama
    Agent --> STT
    Agent --> TTS
    Agent --> DB
    Policy --> HA
    Wake --> Client

    HA --> Leviton["Leviton Devices"]
    HA --> Matter["Matter Devices"]
    HA --> Nest["Google Nest"]
    HA --> UniFi["UniFi"]
    HA --> IoT["Other IoT Devices"]
```

### Home Assistant

Home Assistant is responsible for:

- Device discovery and integration.
- Entity and area management.
- Device state management.
- Automations and scenes.
- Event subscriptions.
- Supported device communication protocols.
- Deterministic home automation commands.

Home Assistant must remain independently operational when the custom assistant or AI infrastructure is unavailable.

Home Assist extends Home Assistant through supported APIs and integrations rather than maintaining a fork of Home Assistant Core.

### Assistant API

The Assistant API is a NestJS application responsible for:

- Conversational session management.
- AI model orchestration.
- Speech recognition and synthesis orchestration.
- Agent tool registration and execution.
- Home Assistant integration.
- Context and memory management.
- Authorization and device interaction policies.
- Real-time client communication.
- Satellite management.
- Operational diagnostics and audit logging.

The API acts as the trusted boundary between user-facing clients and privileged infrastructure services.

### Assistant Web

Assistant Web is an optional React and Vite client for local chat, fullscreen interaction, media checks and diagnostics. Browser access to household tools remains deferred.

### Artificial Intelligence

Ollama provides local language model inference.

Supported capabilities are expected to include:

- Natural language understanding.
- Conversational responses.
- Structured tool calling.
- Context-aware reasoning.
- Multimodal image analysis.
- Household assistance.

AI providers must be replaceable without requiring changes to core application or domain logic.

### Voice Processing

The intended voice processing pipeline is:

```mermaid
flowchart TD
    Input["Microphone"]
    Activation["Push-to-talk / Wake Word"]
    VAD["Voice Activity Detection"]
    STT["Speech-to-Text"]
    Routing["Intent Routing"]
    HA["Deterministic Home Assistant Commands"]
    Agent["Conversational Agent"]
    Response["Response Generation"]
    TTS["Text-to-Speech"]
    Output["Speaker / Display"]

    Input --> Activation
    Activation --> VAD
    VAD --> STT
    STT --> Routing
    Routing --> HA
    Routing --> Agent
    HA --> Response
    Agent --> Response
    Response --> TTS
    TTS --> Output
```

Deterministic home automation commands should be preferred over language model inference when practical.

### Assistant Satellites

A satellite is a client device that provides one or more physical interaction capabilities:

- Microphone.
- Speaker.
- Camera.
- Display.
- Wake word detection.
- Touch or keyboard input.

Voice development starts in the paired browser. The [headless satellite](docs/adr/0012-headless-satellite.md) remains a later hardware decision. Hands-free activation will be opt-in. [Audio retention](docs/adr/0013-audio-privacy.md) and [model training](docs/adr/0014-model-lifecycle.md) require separate approval.

Future satellites may include tablets, dedicated touchscreen devices, Raspberry Pi-based devices, embedded hardware, or native desktop applications.

## Device Integrations

### Leviton Decora Smart

Leviton smart switches and dimmers are the initial target device integration.

Expected capabilities include:

- Device discovery.
- Entity state retrieval.
- On and off control.
- Brightness adjustment.
- Room and area organization.
- Scene integration.
- State change subscriptions.

Matter-based local control is preferred where supported by the specific device model and firmware.

The Home Assistant Leviton Decora Wi-Fi integration may be used as an alternative where local Matter integration is unavailable.

### Google Nest

Google Nest integration is planned but is outside the initial implementation scope.

Potential capabilities include:

- Thermostat state and control.
- Camera and doorbell integration.
- Motion and supported device events.
- Camera streaming.
- Google Cast integration.

Google Nest integration may require Google Device Access registration, cloud APIs, OAuth configuration, and Cloud Pub/Sub.

Supported capabilities vary by device model.

Existing Google Home routines and automations should not be assumed to support automatic migration.

### UniFi

Future integration may include:

- Network infrastructure monitoring.
- Client connectivity information.
- Network availability monitoring.
- UniFi Protect cameras.
- Security events.
- Home lab operational diagnostics.

### Additional Integrations

Future device protocols and ecosystems may include:

- Matter.
- Thread.
- Zigbee.
- Z-Wave.
- MQTT.
- Environmental sensors.
- Energy monitoring.
- UPS monitoring.
- NAS monitoring.

All integrations should use Home Assistant as the primary device abstraction layer where practical.

## Security and Privacy

Home Assist interacts with physical household infrastructure and potentially sensitive audio and video data.

Security and privacy are foundational requirements.

- Privileged integrations are accessible through trusted backend services.
- AI-generated tool calls are treated as untrusted input.
- Device actions require validated arguments and authorization.
- Device access is restricted through explicit policies and allowlists.
- Sensitive actions require additional authentication or confirmation.
- Arbitrary shell execution is not available to the assistant.
- Credentials and integration tokens are never exposed to browser clients.
- Continuous audio and video recording are disabled by default.
- Household media is processed locally wherever practical.
- Administrative operations are auditable.
- Production network communication uses appropriate transport security.
- Services operate with the minimum required permissions.

Home automation and security functions must not depend exclusively on language model availability.

## Failure Behaviour

| Failure                     | Expected behaviour                                         |
| --------------------------- | ---------------------------------------------------------- |
| Internet unavailable        | Local devices and automations remain operational.          |
| Ollama unavailable          | Deterministic home automation remains available.           |
| Assistant API unavailable   | Home Assistant remains independently operational.          |
| Speech services unavailable | Text and manual device controls remain available.          |
| Satellite unavailable       | Other clients and automations remain operational.          |
| NAS unavailable             | Active services continue using local storage.              |
| Vendor cloud unavailable    | Locally controlled devices remain operational.             |
| Power outage                | Essential services continue for the available UPS runtime. |

## Technology Stack

This table includes planned capabilities. Check the [manifest](package.json) and [lockfile](pnpm-lock.yaml) for installed tooling.

| Category                   | Technology                              |
| -------------------------- | --------------------------------------- |
| Monorepo                   | Nx                                      |
| Package management         | pnpm                                    |
| Language                   | TypeScript                              |
| Runtime                    | Node.js                                 |
| Backend                    | NestJS                                  |
| Frontend                   | React                                   |
| Frontend bundler           | Vite                                    |
| Frontend routing           | React Router                            |
| Home automation            | Home Assistant Container                |
| AI inference               | Ollama                                  |
| Speech-to-text             | Faster Whisper                          |
| Text-to-speech             | Piper                                   |
| Wake word detection        | openWakeWord                            |
| Speech interoperability    | Wyoming Protocol                        |
| Persistence                | PostgreSQL                              |
| IoT messaging              | MQTT / Eclipse Mosquitto, when required |
| Containerization           | Docker                                  |
| Deployment                 | Docker Compose                          |
| Linting                    | ESLint                                  |
| Formatting                 | Prettier                                |
| Unit testing               | Vitest                                  |
| Browser end-to-end testing | Playwright                              |
| Infrastructure testing     | Testcontainers                          |
| API testing                | Supertest                               |
| HTTP mocking               | Mock Service Worker                     |
| Observability              | OpenTelemetry                           |

## Repository guide

| Topic                                            | Reference                                             |
| ------------------------------------------------ | ----------------------------------------------------- |
| Setup, applications, tests and directory layout  | [Local development](docs/development/README.md)       |
| Milestones, dependencies and acceptance criteria | [Implementation roadmap](docs/development/ROADMAP.md) |
| Engineering rules and agent workflow             | [AGENTS.md](AGENTS.md)                                |
| Significant design decisions                     | [Architecture decision records](docs/adr/README.md)   |
| Library boundaries                               | [Nx libraries](docs/libs/README.md)                   |
| Planned service ports and configuration          | [Infrastructure](docs/infrastructure/README.md)       |
| Local containers and home lab operations         | [Deployment](docs/deployment/README.md)               |

## References

- [Home Assistant](https://www.home-assistant.io/)
- [Home Assistant Core](https://github.com/home-assistant/core)
- [Home Assistant Developer Documentation](https://developers.home-assistant.io/)
- [Ollama](https://github.com/ollama/ollama)
- [Wyoming Protocol](https://github.com/rhasspy/wyoming)
- [Wyoming Faster Whisper](https://github.com/rhasspy/wyoming-faster-whisper)
- [Wyoming Piper](https://github.com/rhasspy/wyoming-piper)
- [openWakeWord](https://github.com/dscripka/openWakeWord)
- [Nx](https://nx.dev/)
- [NestJS](https://nestjs.com/)
- [React](https://react.dev/)
- [Vitest](https://vitest.dev/)
- [Playwright](https://playwright.dev/)
