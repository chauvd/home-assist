# Nx libraries

Use Nx to generate libraries under the root `libs/` directory as capabilities are implemented.

Keep shared contracts browser-compatible and free of server dependencies. Give each project platform and type tags and expose a public entry point.

## Planned boundaries

| Area | Responsibilities |
|---|---|
| `agent/` | Core orchestration, tools, policies, prompts and memory |
| `integrations/` | Home Assistant, Ollama and Wyoming adapters |
| `media/` | Audio and vision processing |
| `shared/` | Public contracts and configuration with explicit platform boundaries |

Follow the [Nx dependency rules](../../AGENTS.md#8-nx-module-boundaries).
