# Service configuration

Keep reproducible service configuration in the root `infrastructure/` directory as services are introduced. Store credentials separately and direct generated state to named volumes or the ignored root `runtime/` directory. Never place a live Home Assistant configuration directory under source control.

For the split between deployment inputs and reloadable API settings, see the [configuration lifecycle](configuration.md). The settings below describe the current platform.

## Development services

[Compose](../../compose.yaml) runs the API and web scaffolds as the unprivileged Node user. Only the web service publishes a port on host loopback. Set `WEB_PORT` to an available host port (default 4200). Vite uses the server-side `DEV_API_PROXY` setting to forward `/api` to `http://api:3000` on the internal applications network. The API has no external network. For local processes, set the proxy to `http://localhost:3000` if needed. Do not put credentials in proxy URLs.

The [development image](../../deployment/local/Dockerfile) pins Node to the [.nvmrc](../../.nvmrc) version and installs the package manager specified in the root manifest. Update both Node pins together. Use explicit versions or digests for future images. Use independent, bounded HTTP health checks for each service. Verify cross-service communication separately using the [deployment smoke test](../deployment/README.md#local-containers).

## Assistant database

The [root Compose file](../../compose.yaml) pins PostgreSQL 17.12 by image digest. Its database is `assistant` and the restricted login is `assistant_runtime`. It exposes no host port. The [persistence overlay](../../deployment/local/compose.persistence.yaml) joins the API to the internal storage network. Only the runtime database secret is mounted in the API. Platform startup and refresh select the overlay when `private/persistence.local` exists. PostgreSQL shares the `home-assist` project lifecycle. The `persistence` profile allows independent database maintenance. Without the overlay or profile, standalone development requires no database credentials. Existing volumes are selected through `ASSISTANT_DB_VOLUME` and `ASSISTANT_DB_EXTERNAL` as described in the [deployment guide](../deployment/README.md#assistant-database).

Use independent random secrets in `private/postgres-admin.key`, `private/postgres-runtime.key` and `private/postgres-backup.key`. Each file must contain 32 random bytes encoded as 64 lowercase hexadecimal characters. Supply absolute path overrides with `ASSISTANT_DB_ADMIN_FILE`, `ASSISTANT_DB_RUNTIME_FILE` and `ASSISTANT_DB_BACKUP_FILE`. Restrict access to the operator and the database container's postgres user. On Linux ensure the container UID can traverse and read its mounted files. The initial database setup consumes the admin secret and the first explicit migration uses the runtime secret. Replacing files alone does not rotate existing roles.

See the [startup and recovery guide](../deployment/README.md#assistant-database) and [ADR-0020](../adr/0020-assistant-persistence.md).

### Database maintenance and capacity

Migration 0003 tunes [PostgreSQL autovacuum](https://www.postgresql.org/docs/17/routine-vacuuming.html) and automatic analysis. The vacuum trigger uses 20 dead tuples plus 5% for personal records and 10 plus 5% for preferences. The analysis thresholds use 10 and 5 changes respectively, plus 5%. Keep cluster autovacuum and statistics collection enabled. Normal vacuum makes space reusable. No scheduled full-table rewrite or reindex runs.

The database checks each application insert and preference update against owner-independent budgets. The runtime role cannot change the budgets. Existing per-user retention and expiry still apply.

| Table            | Maximum rows | Aggregate text payload | Physical threshold |
| ---------------- | -----------: | ---------------------: | -----------------: |
| Personal records |        4,096 |                 64 MiB |            128 MiB |
| Preferences      |          512 |                 64 KiB |              8 MiB |
| Events           |         8192 |                 32 MiB |             64 MiB |

Events use the personal record vacuum and analysis thresholds. Their payload counts the serialized JSON details. Migration 0004 grants the backup role read access to this fifth table.

Payload counts message and reply bytes or preference owner and sort value bytes. The [physical check](https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADMIN-DBSIZE) includes indexes and TOAST. It checks the current allocated size before writing, so a write may cross the threshold. Once reached, further inserts and preference updates fail. Deletes remain available. Rejected history saves do not interrupt commands. An explicit save returns a storage error. No record is evicted to satisfy these global limits.

Inspect usage with the deployment guide's `$storage` arguments.

```powershell
docker compose @storage exec -T -u postgres postgres psql -X -d assistant -c "SELECT relation_name, pg_size_pretty(pg_total_relation_size(('assistant.' || relation_name)::regclass)) AS allocated, max_rows, pg_size_pretty(max_payload) AS payload_limit, pg_size_pretty(max_relation) AS threshold FROM assistant.storage_limits"
docker compose @storage exec -T -u postgres postgres df -h /var/lib/postgresql/data
```

These limits do not cap the entire volume. WAL, system catalogs, temporary files and future tables need separate headroom. Normal vacuum may leave allocated bytes unchanged. If a threshold is reached, verify a backup and inspect retention, table bloat and available disk before operator-directed compaction or a reviewed migration to adjust capacity. Never run `VACUUM FULL` during normal assistant use. It needs an exclusive lock and additional disk space. See [scheduled backups](../deployment/README.md#scheduled-backups).

## Service plan

The intended local infrastructure consists of:

| Service        | Default port | Deployment                                  |
| -------------- | -----------: | ------------------------------------------- |
| Home Assistant |         8123 | Docker                                      |
| Assistant API  |         3000 | Docker or local development process         |
| Assistant Web  |         4200 | Vite development server (preview uses 4300) |
| Ollama         |        11434 | GPU container                               |
| Whisper        |        10300 | Internal Docker speech profile              |
| Piper          |        10200 | Internal Docker speech profile              |
| openWakeWord   |        10400 | Docker, optional                            |
| PostgreSQL     |         5432 | Docker, internal                            |
| MQTT           |         1883 | Docker, optional                            |

The default project includes the assistant applications and a private Ollama GPU service. The optional speech profile adds Whisper and Piper. [Home Assistant](../deployment/README.md#home-assistant-container) can run separately or on an external VM. The remaining services are planned.

## Home Assistant access

The [optional lighting writer](../development/api.md#optional-lighting-writer) requires a separate key and startup allowlists. The base Docker deployment has no writer credentials. The [household override](../deployment/README.md#integrated-household-api) mounts existing credentials read-only. Keep the reader and configuration operator keys separate.

For an independently managed HAOS VM use the [host API runbook](../development/api.md). The host API requires an explicit lighting allowlist, a backend token file and a separate reader key file. The base Compose API remains isolated unless the household override is active. The direct checks below apply to the separate Docker Home Assistant deployment.

The local deployment publishes only `127.0.0.1:8123`. Use the following endpoints from this workstation. Container loopback points to the individual container. The assistant applications currently have no route to Home Assistant through Docker service discovery or a configured access token.

- [REST](https://developers.home-assistant.io/docs/api/rest/) uses a bearer token. An anonymous request to `GET /api/` should return 401. Use `GET /api/states/sun.sun` to check one non-device entity with the default Sun integration.
- [WebSocket](https://developers.home-assistant.io/docs/api/websocket/) uses `ws://127.0.0.1:8123/api/websocket`. Wait for `auth_required`, send an auth message with the token and require `auth_ok`. Send `subscribe_events` for `state_changed` and check for a successful result with the matching ID.

For a one-time test, use a dedicated non-administrator account with access to the Sun entity. In its profile under **Security**, create a long-lived access token. From the repository root run `./scripts/test-home-assistant.ps1` in PowerShell and enter the token at the hidden prompt. Revoke it in the profile immediately afterward, even on failure. Clear the clipboard. Never paste tokens into chat, commands, source files or logs.

The [check](../../scripts/test-home-assistant.ps1) reports subscription acknowledgement and disconnects without waiting for a household event or calling a device service. If the state check fails, verify the Sun integration and account permissions. Keep persistent integration credentials on a trusted backend. A token alone does not enforce device allowlists.

## Leviton D26HD

The owner paired the Decora Smart Wi-Fi second-generation D26HD dimmer running firmware 2.4.5 with Home Assistant OS on Hyper-V using Matter over Wi-Fi. Keep addresses, pairing codes and household names outside Git.

| Route              | Requirements and trade-offs                                                                                                                                                                                                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Matter over Wi-Fi  | [Leviton documents Matter firmware 2.1.0 or later](https://leviton.com/support/resources/product-support/decora-smart-support/decora-smart-wi-fi/how-do-i-update-my-decora-smart-wi-fi-2nd-gen-device-to-support-matter). Prefer local Matter control when available. Upgrading removes an existing HomeKit pairing. |
| HomeKit over Wi-Fi | For pre-Matter firmware with HomeKit support, look under **Settings → Devices & services** for an unpaired [HomeKit Device](https://www.home-assistant.io/integrations/homekit_controller/). Discovery needs mDNS. Leave an existing pairing intact until a migration is approved.                                   |
| My Leviton cloud   | [Leviton Decora Wi-Fi](https://www.home-assistant.io/integrations/decora_wifi/) uses the vendor API and requires internet access. Its known-working list omits D26HD. Model compatibility is unverified.                                                                                                             |

[Home Assistant Matter](https://www.home-assistant.io/integrations/matter/) needs a Matter Server with local IPv6 and mDNS connectivity. The original Docker Desktop bridge had IPv6 disabled. The active deployment uses Home Assistant OS on Hyper-V. See the [network limitations](../deployment/README.md#network-limitations) before changing the deployment.

### Commissioning prerequisites

For an [independently managed Home Assistant OS VM](../deployment/README.md#independently-managed-home-assistant), connect the Companion app to the VM. The Docker container's loopback address is specific to the laptop. [Docker Desktop host networking](https://docs.docker.com/engine/network/drivers/host/) alone does not establish LAN multicast reachability.

1. Verify that the Matter Server host has local IPv6 and mDNS connectivity on the dimmer's network. For [Home Assistant OS on Hyper-V](https://www.home-assistant.io/installation/windows/), this requires an external virtual switch. Verify network access before moving an existing installation.
2. Confirm the Home Assistant Companion app can sign in securely on the trusted network. In **Settings → Devices & services**, add the Matter integration. On a standard HAOS installation, accept the default to install the official Matter Server app. Verify its connection before opening a pairing window.
3. Follow the [Matter commissioning guide](https://www.home-assistant.io/integrations/matter/) in the phone app. For first-time commissioning, use the private code from My Leviton. If a Matter controller already manages the dimmer, use that controller's sharing flow instead. Avoid resetting the dimmer.
4. Confirm the resulting entity and read its state. Verify the connected load is lighting and obtain explicit approval for the specific entity and operations before any on/off or brightness test.

## Ollama

The [Docker service](../adr/0006-docker-ollama.md) uses a named model volume, disables cloud inference and exposes no host port. See [model import and verification](../deployment/README.md#ollama-runtime). No model is pulled at startup.

| Setting                     | Behaviour                                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OLLAMA_CHAT_MODEL`         | Exact installed local name from `ollama list`. Empty disables chat. The API checks local model metadata and completion capability before sending prompts.                                                                       |
| `OLLAMA_ROUTER_MODEL`       | Optional installed Ollama model for read-only light tool selection. Defaults to `OLLAMA_CHAT_MODEL`. Requires tool support. Existing permission checks still apply. A local PEFT adapter directory is not an Ollama model name. |
| `OLLAMA_BASE_URL`           | Host-run API defaults to `http://127.0.0.1:11434`. Compose sets `http://ollama:11434`.                                                                                                                                          |
| `OLLAMA_TIMEOUT_MS`         | Total model request budget, 1–300000 ms. Defaults to 180000.                                                                                                                                                                    |
| `OLLAMA_KEEP_ALIVE_SECONDS` | Idle residency requested for startup warm-up and chat, 1 to 86400 seconds. Defaults to 1800 (30 minutes).                                                                                                                       |
| `OLLAMA_WARMUP`             | `true` (default) or `false`. Run one local synthetic one-token request in the background at API startup when a model is configured.                                                                                             |
| `OLLAMA_CONCURRENCY`        | Maximum simultaneous chat requests per API process, 1–4. Defaults to one. Excess requests fail immediately.                                                                                                                     |

Change warm-up and idle residency by recreating the API. Each request uses Ollama's [keep_alive setting](https://docs.ollama.com/faq) for the selected model. GPU memory pressure can evict models sooner. The API checks [loaded models](https://docs.ollama.com/api/ps) without extending residency. The inference deadline also bounds startup warm-up and can be [reloaded](configuration.md) for subsequent requests.

Choose a completion-capable model that fits available GPU memory with room for context. Measure first-token latency and timeout rates with synthetic prompts before increasing concurrency. Evaluate schema adherence and tool selection per model. Neither advertised capability enables tools. The current interface is text only.

See the [local chat workflow](../development/README.md#local-chat). Keep these development endpoints on loopback. They perform no device actions and retain no conversation history in the application.

## Wyoming speech

[Faster Whisper](https://github.com/OHF-Voice/wyoming-faster-whisper) and [Piper](https://github.com/OHF-Voice/wyoming-piper) communicate with the API over [Wyoming](https://github.com/OHF-Voice/wyoming). Only the API and speech engines join the internal speech network. The runtime uses cached models only. Do not publish these unauthenticated TCP services. See [ADR-0007](../adr/0007-local-speech.md) and [provisioning instructions](../deployment/README.md#speech-services).

| Setting                  | Default            | Purpose                                                                                                                                                                 |
| ------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WHISPER_MODEL`          | `tiny-int8`        | Small multilingual model in the `whisper-models` volume                                                                                                                 |
| `WHISPER_INITIAL_PROMPT` | Empty              | Optional recognition context. Use short, non-sensitive phrases. Avoid write commands. Recreate Whisper after changes and test similar sounding words for unwanted bias. |
| `WHISPER_LANGUAGE`       | `en`               | Fixed language for Whisper requests, Ollama replies and playback validation. Choose a matching Piper voice.                                                             |
| `PIPER_VOICE`            | `en_US-lessac-low` | US English, 16 kHz. Voice files persist in `piper-voices`.                                                                                                              |
| `SPEECH_TIMEOUT_MS`      | 30000              | Per-operation TCP deadline including connection, from 1 to 120000 ms                                                                                                    |

Set `WHISPER_LANGUAGE` to a lowercase language code such as `en` or `fr`. Automatic detection is disabled. Recreate both `api` and `whisper` after changing it. For the optional host API, use the same value in `private/satellite.env` and restart the host. The model and voice must support the language. This setting does not translate the UI, lighting grammar or deterministic tool replies.

Compose connects to `whisper:10300` and `piper:10200`. Host processes default to loopback on those ports and require separate local engines. Use the Docker API for the isolated deployment. The API accepts two active requests per engine per process on isolated sockets. Further concurrent requests return busy. A disconnect closes the corresponding TCP socket. The engines use built-in image health checks. The [synthetic test](../development/README.md#local-speech) checks actual processing separately.

For English-only GPU recognition, set `WHISPER_MODEL=medium.en` and `WHISPER_LANGUAGE=en` in the ignored root `.env`. Provision that model before offline startup. Select a multilingual model when changing languages.

Each service is capped at two CPUs. Allow up to 2 GiB for Whisper and 1 GiB for Piper with these defaults. Larger models may require higher limits or longer deadlines. The optional [GPU override](../deployment/README.md#nvidia-speech-acceleration) raises host memory limits to 4 GiB and 3 GiB respectively. It shares NVIDIA devices with Ollama without reserving VRAM. The [speech images](../../deployment/local/speech/Dockerfile) use CUDA 12 for CTranslate2 and CUDA 13 for ONNX Runtime GPU. Recheck library compatibility and both upstream version pins when upgrading the base services. The API buffers bounded audio in memory. Docker log collection is disabled for the engines to avoid recording text. Keep credentials, audio and transcripts out of model volumes.

## Container configuration examples

Environment-specific configuration must be externalized from application code.

The intended configuration includes:

```dotenv
TZ=America/Toronto

OLLAMA_CHAT_MODEL=

WHISPER_HOST=whisper
WHISPER_PORT=10300

PIPER_HOST=piper
PIPER_PORT=10200
```

These values represent containerized development defaults. Host-based development may require different service addresses.

Actual credentials, tokens, certificates, and household-specific configuration must never be committed to source control.
