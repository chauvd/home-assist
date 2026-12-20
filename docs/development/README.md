# Local development

Run commands from the directory containing `nx.json`. See the [project overview](../../README.md) for the intended architecture and the [roadmap](ROADMAP.md) for current progress.

## Setup

Use Git, Node.js 26 or later (development version in [`.nvmrc`](../../.nvmrc)) and pnpm 12.30.1 from [package.json](../../package.json). Use PowerShell for Windows scripts and a modern browser for the web app. Unit tests run without credentials, containers, models or physical devices.

```powershell
pnpm install --frozen-lockfile
node scripts/check-workspace.mjs
pnpm peers check
pnpm nx report
pnpm nx show projects
```

EditorConfig and Git normalize text to LF except Windows batch scripts. The recommended VS Code Prettier extension reads the root configuration. A workspace Prettier CLI is not installed.

## Applications

| Nx project | Purpose | Command or configuration |
|---|---|---|
| `assistant-api` | NestJS API | `pnpm nx serve assistant-api` on port 3000 under `/api` |
| `assistant-web` | React SPA | `pnpm nx dev assistant-web` on port 4200, preview on 4300 |
| `assistant-api-e2e` | Jest and Axios HTTP smoke test | See the teardown warning below |
| `assistant-web-e2e` | Playwright browser tests | `pnpm nx e2e assistant-web-e2e` starts or reuses a web server |

Use [`.env.example`](../../.env.example) for optional local overrides. Inspect inferred targets with `pnpm nx show project assistant-api` or `pnpm nx show project assistant-web`. Use `pnpm nx graph` to explore project dependencies.

## Validation

**API E2E warning.** The [generated teardown](../../apps/assistant-api-e2e/src/support/global-teardown.ts) kills the process on the configured port even if another application owns it. Avoid the API E2E project's `test` and `e2e` targets and unrestricted workspace test runs until teardown tracks process ownership.

```powershell
pnpm nx run-many -t lint
pnpm exec vitest run
pnpm nx run-many -t typecheck
pnpm exec tsc --noEmit -p apps/assistant-api/tsconfig.app.json
pnpm exec tsc --noEmit -p apps/assistant-api/tsconfig.spec.json
pnpm exec tsc --noEmit -p apps/assistant-api-e2e/tsconfig.spec.json
pnpm nx run-many -t build
```

The root Vitest configuration discovers API unit tests and web component tests. Run the three direct compiler checks to cover API sources, unit tests and E2E support files without executing teardown. Builds write generated output. With a verified Git base, use `pnpm nx affected -t lint typecheck build` for scoped checks.

## Testing strategy

The intended layers below include future tooling. The generated HTTP suite still uses Jest and Axios.

| Test category | Technology | Purpose |
|---|---|---|
| Unit | Vitest | Isolated application and domain logic |
| Component | Vitest and React Testing Library | User interface behaviour |
| API | Vitest and Supertest | HTTP endpoints and application behaviour |
| Integration | Vitest and Testcontainers | Infrastructure and provider interactions |
| End-to-end | Playwright | Complete browser workflows |
| AI evaluation | Dedicated evaluation suites | Model and agent behaviour |
| Hardware | Opt-in integration suites | Physical device interactions |

Normal automated tests must not require physical smart home devices, live AI inference, or external cloud services.

Hardware tests and live AI evaluations must be explicitly enabled.

## Directory conventions

- Keep applications and their E2E suites in `apps/`.
- Create [libraries](../libs/README.md) when code needs a separate public boundary.
- Keep [service configuration](../infrastructure/README.md) separate from [deployment settings](../deployment/README.md).
- Record significant decisions in [ADRs](../adr/README.md).
- Use ignored root directories `runtime/`, `backups/` and `recordings/` for local data if needed. Ignore rules do not encrypt data or protect files already tracked by Git.
