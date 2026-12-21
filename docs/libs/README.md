# Nx libraries

Use Nx to generate libraries under the root `libs/` directory as capabilities are implemented.

Keep shared contracts browser-compatible and free of server dependencies. Give each project platform and type tags and expose a public entry point.

## Dependency rules

The [ESLint configuration](../../eslint.config.mjs) allows browser and server projects to import libraries on their own platform and shared libraries. Shared projects can import only shared libraries. Domain libraries (`type:domain`) cannot depend on infrastructure adapters (`type:integration`).

The API and its E2E suite use `platform:server`. The web app and its Playwright suite use `platform:browser`. Applications (`type:app`) and test suites (`type:e2e`) cannot be imported by other projects.

## Implemented libraries

The [contracts project](../../libs/shared/contracts/README.md) exports browser-compatible types for health, light state, chat events and errors through `@home-assist/contracts`. It has no runtime platform dependencies.

## Planned boundaries

| Area            | Responsibilities                                                     |
| --------------- | -------------------------------------------------------------------- |
| `agent/`        | Core orchestration, tools, policies, prompts and memory              |
| `integrations/` | Home Assistant, Ollama and Wyoming adapters                          |
| `media/`        | Audio and vision processing                                          |
| `shared/`       | Public contracts and configuration with explicit platform boundaries |

Follow the [Nx dependency rules](../../AGENTS.md#8-nx-module-boundaries).
