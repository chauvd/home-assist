# Local development

Run commands from the directory containing `nx.json`. See the [project overview](../../README.md) for the intended architecture and the [roadmap](ROADMAP.md) for current progress.

The default setup uses environment variables. See the [configuration workflow](../infrastructure/configuration.md) for optional file settings, validation and live reload.

## Phase 15 model evaluation

See [Local LoRA experiments](model-training.md) for the isolated Python environment, synthetic data splits, measured results and rollback checks.

Run `pnpm exec vitest run apps/assistant-api/src/app/agent/home-baseline.spec.ts` from the workspace root. The [home-v1 fixture](../../apps/assistant-api/src/app/agent/home-baseline.spec.ts) runs in process with synthetic devices, simulated writes and an intentionally incorrect model reply. No model download, Docker, household login or microphone is needed.

Use the development home for prompt work. Reserve the holdout home and its wording for regression checks. Each home repeats seven turns three times with fresh sessions. A changed reading, unauthorized call, wrong target or false confirmation fails the run. The exact wording checks apply to the deterministic fallback only. Measure actual model quality and latency separately. Version new cases independently of model changes and keep candidate prompts free of holdout examples.

## History and memory

In **Settings → History and memory → Review my data → Activity and troubleshooting**, review the latest activity and light details. Activity expires after 30 days. **Clear activity** removes audit metadata only. **Enable troubleshooting for 7 days** saves light names, readings, prepared replies and narration details across the account. Each entry expires after seven days. **Stop and delete troubleshooting data** clears those details and withdraws consent. These controls do not affect history, memories, audio or training. Older backups may retain deleted entries.

Open **Settings > History and memory > Review my data** after signing in. The browser requests your saved records only when you open them. All satellites signed in as the same Home Assistant user share this data. Give shared rooms a separate account if other people have access to the screen.

With [storage connected](../deployment/README.md#connect-the-authenticated-api), history automatically keeps your latest 100 completed exchanges for up to 30 days, including the submitted voice clip, its original transcript, the interpreted request, the reply and feedback. Click **Load recording** to fetch audio on demand. The newest conversation appears first, with turns in chronological order. Old exchanges without conversation IDs remain separate. **New chat** and **Clear conversation** clear the active tab only. Delete individual exchanges or all saved history separately. The assistant does not replay stored history into its model. Never include secrets in chat. The API skips common credential patterns but cannot identify every secret.

Use **Remember** to add up to 20 short notes. General chat receives saved notes for 90 days or until you forget them. To edit, forget the old note and save a new one. History and memory have no enable switches. Deletion does not retract earlier model replies, clear other open tabs or erase existing backup copies. Training and dataset export remain off. The small thumbs beside a reply select, replace or clear a rating. Standalone voice reactions like "thank you", "that didn't work" and "that wasn't correct" update the last reply without chat inference or playback. Use the normal wake cue first. A manual correction preserves the original reaction text. Change the order of lists with **Light list order** and use **Reset order** to restore name sorting.

## Isolated database test

After setup, run `pnpm test:postgres` with Docker available. The first run may download the pinned PostgreSQL image. This opt-in test uses generated users and credentials, a unique Compose project, a disposable volume and an ephemeral IPv4 loopback port. It checks migrations, checksum drift, role restrictions, user isolation on a reused connection, container replacement, table quotas, failed backup preservation, daily rotation, automatic archive restore and deletion. Cleanup targets only the temporary project and its fixture files. The normal Vitest suite requires no database.

## Setup

Use Git, Node.js 26 or later (development version in [`.nvmrc`](../../.nvmrc)) and pnpm 12.30.1 from [package.json](../../package.json). Use PowerShell for Windows scripts and a modern browser for the web app. Unit tests run without credentials, containers, models or physical devices.

```powershell
pnpm install --frozen-lockfile
node scripts/check-workspace.mjs
pnpm peers check
pnpm nx report
pnpm nx show projects
```

EditorConfig and Git normalize text to LF except Windows batch scripts. The recommended VS Code Prettier extension and workspace CLI use the root configuration.

## Commit and push checks

Installation runs Husky through `prepare`. Run `pnpm run prepare` to restore hooks in an existing checkout. Verify that `git config --get core.hooksPath` returns `.husky/_`.

- On commit, lint-staged applies ESLint fixes to staged JavaScript and TypeScript and formats supported staged files with Prettier. Review automatic edits with `git diff --cached` if a check fails.
- Use Conventional Commits such as `feat(api): add health endpoint` or `docs: update setup guide`. Scopes are optional. Commitlint rejects malformed messages.
- Before pushing, Nx checks lint and types for projects affected since the common ancestor with `origin/main`. Missing history or a non-HEAD push triggers a full check of the working tree. Direct API typechecks and Vitest always run for updates. Use `pnpm run check` for the full local check.
- [CI](../../.github/workflows/ci.yml) validates commit messages and checks changed files without fixes on pull requests and pushes to `main`. Formatting checks begin with the commit introducing lint-staged. CI also runs `pnpm run check:ci` for workspace checks and builds. Require the `validate` job in repository settings to enforce it before merging.

## Applications

Browse `/api/docs` or import `/api/openapi.json`. See the [Assistant API guide](api.md) for local URLs, health endpoints, HTTP contracts and the opt-in read-only HAOS check.

| Nx project          | Purpose                        | Command or configuration                                      |
| ------------------- | ------------------------------ | ------------------------------------------------------------- |
| `assistant-api`     | NestJS API                     | `pnpm nx serve assistant-api` on port 3000 under `/api`       |
| `assistant-web`     | React SPA                      | `pnpm nx dev assistant-web` on port 4200, preview on 4300     |
| `assistant-api-e2e` | Jest and Axios HTTP smoke test | See the teardown warning below                                |
| `assistant-web-e2e` | Playwright browser tests       | `pnpm nx e2e assistant-web-e2e` starts or reuses a web server |

Use [`.env.example`](../../.env.example) for optional local overrides. Inspect inferred targets with `pnpm nx show project assistant-api` or `pnpm nx show project assistant-web`. Use `pnpm nx graph` to explore project dependencies.

## Interactive satellite

Follow the [terminal demo](satellite.md) to provision the host identity, start the loopback API and try `pnpm satellite:chat`. Phase 9 starts with the paired browser. The [turn API](api.md#satellite-turns) stays available for future headless clients.

## MCP practice

Follow the [MCP walkthrough](mcp.md) to create, discover and call a simulated light tool. Start with `pnpm mcp:demo list`, then try `pnpm mcp:http` for authenticated loopback HTTP. No credentials or running containers are required.

## Browser satellite

For [Home Assistant sign-in](satellite.md#browser-sign-in), use **Continue with Home Assistant**. The one-time code instructions below apply only to standalone mode.

For “List lights” and “Is it on?”, enable the [paired browser integration](satellite.md#paired-browser-satellite) on the workstation. [Power and brightness](satellite.md#power-and-brightness) require separate authorization. Use the [integrated household API](../deployment/README.md#integrated-household-api) for one Docker deployment. Only the legacy split configuration needs a separate host API.

Open [Overview](http://127.0.0.1:4200/). Run `docker compose exec api node scripts/pair-browser.mjs` from a private terminal and paste the one-time code into the pairing screen within five minutes. For a host-run API, use `node scripts/pair-browser.mjs` under the API user. Keep codes out of logs and transcripts. The browser receives an HttpOnly cookie valid for eight hours or until API restart. Use **Settings > Sign out** to end the session. Re-pair after expiry.

For voice, select **Enable local voice for this session** when pairing. If already paired, sign out first. Start the [local speech services](../deployment/README.md#speech-services). Open **Assistant** or **Satellite** with an empty draft. Select devices in **Settings > Media devices** if needed.

1. Allow microphone access. When ready, say **Hey Jarvis** and wait for the short rising chime before speaking. When muted, watch for the violet microphone instead.
2. Speak once and pause for two seconds. Speaking again resets the timer. After sustained sound, the browser stops the microphone on silence and sends the recording to local Whisper. A valid transcript is submitted immediately. Try “List all lights”. A recognition error can operate enabled lights. **Stop listening** discards a pending recording. Continuous noise or silence times out at 30 seconds. Stopping after submission cannot undo a command.
3. The top-right speaker button toggles all app sounds, including both listening chimes, automatic replies and the speaker test. Sound starts enabled. The browser remembers this choice across reloads and honors a previous spoken-replies opt-out as mute. Muting does not stop the microphone.
4. The API prepares a short summary for lighting results. For light lists, chat shows the cards alone and Piper reads the summary. For general chat, replies shorter than 250 characters go directly to Piper. Longer replies use the local model to create a spoken summary. A three-dot bubble appears below the submitted message during response generation and speech preparation. Voice requests show the bubble only once the transcript is visible. The full reply appears when playback begins or as soon as it is complete if sound or voice is disabled. If summarization or playback fails, read the text in chat. **Cancel** stops playback.

**Stop listening** cancels pending capture or transcription and blocks listening until you select **Resume listening**. This local browser preference leaves spoken replies and explicit device tests available. A disconnected or muted input discards an unfinished recording.

Voice input recognizes eight exact inventory mishearings (`Let's light.`, `Last Lights`, `List, likes.`, `Showlights.`, `And show all lights.`, `Show all light.`, `To all lights.`, `List of lights.`) as `List lights`. A corrected turn shows the original transcript above the request. Typed input skips this correction. It never infers a write or changes a device name.

The microphone and audio buffers are temporary. Hiding the tab or leaving the conversation page stops active audio. Voice requires a browser with MediaRecorder and Web Audio support on loopback. Raw audio stays local. Transcripts appear in the current chat like typed messages.

Send a message. Switch between `/assistant` and `/satellite` during a reply or stop the stream. Fullscreen requires a user gesture and browser support. The tab keeps up to 24 turns in memory. Each request sends only the current message. Clear the transcript in `/settings` or reload the page.

The browser uses same-origin `/api/inference/chat` and `/api/health/dependencies`. Vite proxies to loopback port 3000 by default and Compose supplies the internal API address. Keep the app on loopback. The [workstation credential](../deployment/README.md#workstation-identity) is for native clients only. Never enter household keys in chat or browser configuration. Check `/admin/diagnostics` for service availability. The app checks every 30 seconds and allows manual retry.

Use `/settings/media` on loopback or HTTPS. Browsers may hide device labels until permission is granted and may only support default speaker output. Selections last until reload. Explicit tests show a microphone meter, a muted camera preview or a local tone. Tests stop on cancellation, navigation away, hiding the tab or after 15 seconds. The page neither records nor uploads media.

Run `pnpm nx e2e assistant-web-e2e` with Playwright browsers installed. Set `BASE_URL` to an existing local web server to skip starting Vite. Tests intercept the API and simulate media access.

### Hands-free browser mode

Use a speech-enabled pairing on the [satellite](http://127.0.0.1:4200/satellite) or Assistant page. [Prepare the wake models](../deployment/README.md#browser-wake-models) once. The microphone at the left of the message field initializes automatically. An amber dot means startup or permission is pending. Green means the detector is ready for Hey Jarvis. Violet means activated. Plain gray indicates a temporary pause, a gray slash means disabled, and a red slash means blocked or unavailable. Hover over the microphone, speaker or other status icons for the current state and available action. Allow microphone access when prompted. If the browser blocks audio, press **Resume listening**. After initialization, say **Hey Jarvis**, wait for the chime or the violet microphone, then ask one question. Pause for two seconds to send. A lower, falling chime marks the end of listening, including a timeout without speech. It does not confirm that a command succeeded.

- The detector runs locally while the page is visible. It pauses for typed drafts, processing and playback, then resumes. Stop listening to release the microphone. Hidden pages release the microphone and resume on return. The microphone icon toggles between **Stop listening** and **Resume listening** and remembers your choice across reloads. After a device interruption, press **Resume listening**.
- If there is no sustained speech within about five seconds of activation, the client discards the audio and returns to waiting. A continuous request reaching 30 seconds is discarded. A wake event carries no additional authorization. An active paired session still has its existing grants.
- The English model can also trigger on "Jarvis" alone. Speech after an unintended activation can be transcribed and submitted. Disable listening when that would be inappropriate. No wake-word detection runs in the background. The browser requires AudioWorklet, a secure context, 16 kHz Web Audio and WebAssembly support. Use text chat if unavailable.
- Run `node --env-file-if-exists=.env scripts/test-wake.mts` with the configured local workstation identity and 16 kHz Piper to compare synthetic clean and noisy examples. The workstation key authenticates only the synthesis request. The experiment uses no household credentials or microphone. Detection times are offsets from synthetic clip start in 80 ms steps. The results vary across Piper runs. See the [Phase 10 results](ROADMAP.md#phase-10--wake-word-and-hands-free-operation).

## Local chat

Follow the [runtime setup](../deployment/README.md#ollama-runtime) and use `./scripts/ollama.ps1 List` to select an imported model. Set `OLLAMA_CHAT_MODEL` in the ignored root `.env` or the current shell before creating containers. For a host-run API, use `http://127.0.0.1:3000/api/inference` directly. The API listens on loopback by default. Base Compose sets `API_BIND_HOST=0.0.0.0` inside the unpublished API container for the web proxy.

```powershell
docker compose up -d --build --wait api ollama web
./scripts/setup-workstation.ps1
$keyFile = Join-Path $env:LOCALAPPDATA 'HomeAssist\workstation.key'
$headers = @{ Authorization = 'Bearer ' + [IO.File]::ReadAllText($keyFile) }
$url = 'http://127.0.0.1:4200/api/inference'
Invoke-RestMethod "$url/health" -Headers $headers -MaximumRedirection 0
$body = @{ message = 'Describe a rainbow in one sentence.' } | ConvertTo-Json
Invoke-RestMethod "$url/chat" -Method Post -ContentType application/json -Body $body -Headers $headers -MaximumRedirection 0
Remove-Variable headers
```

Use the configured web port if it differs. After a model change run `docker compose up -d --wait api` to apply it to the API. See [Ollama configuration](../infrastructure/README.md#ollama) for limits. The [platform script](../../scripts/platform.ps1) preserves existing containers on ordinary startup.

- `GET /api/inference/health` returns a `status` of `disabled`, `ready` or `unavailable`. The status describes validated model metadata. A separate `readiness` field reports `cold`, `warming`, `ready`, `unknown`, `unavailable` or `disabled`. Only a loaded model outside startup warm-up reports ready. This is a residency check, with no latency guarantee. The application health check stays independent of inference.
- `POST /api/inference/chat` accepts JSON with a nonblank `message` up to 4096 UTF-16 code units and optional boolean `stream`. Each request is independent. The default response is `{ "message": "..." }`.
- With `stream: true`, read newline-delimited JSON. Each `delta` has a `text` field. Require a final `done` event for success. A terminal `error` event or a truncated stream indicates failure. Abort the client request to cancel generation.
- Before streaming starts, errors use HTTP 400 for invalid input, 429 for concurrency limits, 502 for malformed model replies, 503 for unavailable inference and 504 for timeouts. Treat all generated text as untrusted.

## Local speech

Install the [workstation key](../deployment/README.md#workstation-identity) first. Native checks use the Windows default path or `ASSISTANT_SATELLITE_KEY_FILE` pointing to a private key file. Follow [speech setup](../deployment/README.md#speech-services) before the opt-in live test. Run `node --env-file-if-exists=.env scripts/test-speech.mjs` against the web proxy. Run it while speech services are idle with diagnostics, recognition and synthesis grants. It checks readiness, transcribes the fixture, validates short and multi-sentence mono PCM WAV responses and checks rejection of malformed or oversized inputs. Timings include loopback requests and exclude playback. The sample in `scripts/fixtures/synthetic-en.wav` is synthetic Piper speech saying “The sky is blue and the grass is green.” No microphone, speaker or household recording is required.

For a stricter short-phrase evaluation, run `node --env-file-if-exists=.env scripts/test-speech.mjs --commands` with a 16 kHz Piper voice. The script synthesizes four inventory requests and two controls, including `List flights`. It tests each clip with three silence patterns and reports exact matches ignoring case and punctuation. The optional evaluation exits nonzero for a mismatch. It never submits transcripts to chat or device tools. Results vary with synthesized pronunciation. Compare against real speech separately with permission.

Both operations are stateless POST requests under `http://127.0.0.1:4200/api/speech` with the default web port. Disconnect to cancel. Keep these endpoints on loopback.

| Route         | Request                                                                             | Response                                                                       |
| ------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `/transcribe` | Binary `audio/wav`, up to 30 seconds of mono 16 kHz signed 16-bit little-endian PCM | JSON with a `text` field                                                       |
| `/synthesize` | `application/json` with only a nonblank `text` string up to 500 UTF-16 code units   | `audio/wav` containing up to 60 seconds of mono 16-bit PCM at the voice's rate |

Use a standard 44-byte RIFF/WAVE header with one PCM format chunk and one data chunk. Decode compressed media, downmix to mono and resample before upload. Browser WebM/Opus, WAV metadata chunks and stereo are unsupported. A synthesized result may need resampling or trimming before transcription.

Invalid input returns 400, oversized input or output 413, empty transcription 422, a busy engine 429, malformed provider output 502, unavailable services 503 and timeout 504. Treat transcripts as untrusted input. The speech endpoints do not invoke the conversational agent or control any devices.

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

| Test category | Technology                       | Purpose                                  |
| ------------- | -------------------------------- | ---------------------------------------- |
| Unit          | Vitest                           | Isolated application and domain logic    |
| Component     | Vitest and React Testing Library | User interface behaviour                 |
| API           | Vitest and Supertest             | HTTP endpoints and application behaviour |
| Integration   | Vitest and Testcontainers        | Infrastructure and provider interactions |
| End-to-end    | Playwright                       | Complete browser workflows               |
| AI evaluation | Dedicated evaluation suites      | Model and agent behaviour                |
| Hardware      | Opt-in integration suites        | Physical device interactions             |

Normal automated tests must not require physical smart home devices, live AI inference, or external cloud services.

Hardware tests and live AI evaluations must be explicitly enabled.

## Directory conventions

- Keep applications and their E2E suites in `apps/`.
- Create [libraries](../libs/README.md) when code needs a separate public boundary.
- Keep [service configuration](../infrastructure/README.md) separate from [deployment settings](../deployment/README.md).
- Record significant decisions in [ADRs](../adr/README.md).
- Use ignored root directories `runtime/`, `backups/` and `recordings/` for local data if needed. Ignore rules do not encrypt data or protect files already tracked by Git.
