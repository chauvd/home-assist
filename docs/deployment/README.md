# Deployment

Run Compose commands from the repository root. Keep the default application stack and automatic development override at the root for Docker Compose discovery. Optional overlays and the independent Home Assistant project live in [deployment/local](../../deployment/local).

## Whole platform

`Start` preserves running containers. `Refresh` rebuilds and recreates managed services and can interrupt them. The platform script adds the [settings overlay](../../deployment/local/compose.settings.yaml) when `config/local` exists. Follow the [configuration workflow](../infrastructure/configuration.md) to enable it on just the API and reload timeouts without rebuilding.

### Independently managed Home Assistant

For an existing Home Assistant OS VM or another external installation, run the following once per checkout from the repository root. The Git-ignored marker makes all three actions manage only the Docker applications.

```powershell
New-Item -ItemType File -Path scripts/external-home-assistant.local
./scripts/platform.ps1 Start -WhatIf
```

Expect **Development applications only**. The script leaves the VM powered independently and does not configure an API endpoint. Use `-HomeAssistantProvider External` for a single invocation without a marker. The explicit provider takes precedence. New checkouts default to Docker. Avoid starting the legacy container while the VM is active.

The VM stores its own backups. Verify the destination and keep an off-VM copy and emergency kit. The Docker backup mount and the loopback-only `scripts/test-home-assistant.ps1` check apply only to the container.

### Docker default

From the repository root, run one of these PowerShell commands. The [platform script](../../scripts/platform.ps1) manages the two Compose projects independently using their existing names and volumes. It leaves native Ollama and unrelated Docker projects alone.

| Command                          | Effect                                                                                                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `./scripts/platform.ps1 Start`   | Start Home Assistant, then the API and web app. Create missing containers, resume stopped ones and wait for health without replacing running containers. |
| `./scripts/platform.ps1 Stop`    | Stop the applications, then Home Assistant. Missing or already stopped containers need no cleanup. Containers and volumes remain in place.               |
| `./scripts/platform.ps1 Refresh` | Rebuild application images without the layer cache, pull the pinned Home Assistant image and recreate both projects, including stopped services.         |

**Stop and Refresh interrupt household automation.** Use `docker compose stop api web` or `docker compose up -d --build api web` for application-only work. Start preserves existing containers even after configuration changes. Refresh applies those changes and retains named volumes. It needs registry access and does not upgrade version pins.

Use `-WhatIf` to preview the action. Both configurations are checked before changes. A failed build or pull cancels refresh before recreation. A later error stops the script and can leave a partially running platform. Inspect each project with the commands below, correct the cause and retry. Run `./scripts/test-platform.ps1` to check command selection with simulated Docker calls.

## Home Assistant satellite sign-in

The integrated deployment can use Home Assistant as its satellite identity provider. [Configure assignments](../development/satellite.md#browser-sign-in) before starting. Keep the real file in `private/satellites.json`. Leave it absent to retain standalone workstation authentication. No token is needed in the assignments file.

For an existing integrated deployment, the following maintenance action recreates only the API and web services. It interrupts active requests and invalidates current browser sessions. The platform Start action preserves existing containers and by itself cannot apply new mounts.

```powershell
$files = @('-f','compose.yaml','-f','compose.override.yaml')
if (Test-Path config/local) { $files += @('-f','deployment/local/compose.settings.yaml') }
if (Test-Path scripts/speech-gpu.local) { $files += @('-f','deployment/local/compose.speech-gpu.yaml') }
$files += @('-f','deployment/local/compose.household.yaml','-f','deployment/local/compose.identity.yaml')
if (Test-Path private/persistence.local) { $files += @('-f','deployment/local/compose.persistence.yaml') }
docker compose @files up -d --build --force-recreate --no-deps --wait api web
```

The platform script includes the identity overlay on subsequent starts and refreshes when the file exists. The overlay skips the workstation provisioner and mounts assignments read-only. The API validates the file at startup and rechecks it when authorizing requests. Recreate the API after replacing the file to pick up a new bind-mounted inode. The API rejects standalone pairing codes and workstation bearer keys in this mode. Other operator, reader and writer endpoints retain their original policies.

Keep the existing loopback browser address, including the configured port, throughout login. The browser and API must both reach the configured Home Assistant origin. Use only the approved trusted network for HTTP. Plain HTTP exposes authentication traffic to observers on that network. Prefer HTTPS before changing the network boundary. To roll back, remove the identity overlay and move the assignment file outside the automatic discovery path before recreating the services with the original overlays. Revoke outstanding Home Assistant grants separately.

## Workstation identity

A fresh platform start runs the isolated `provision` job before the API. The job exits after creating or checking the workstation credential. An exited provisioner with status zero is normal. Existing API containers need recreation to pick up the new mount. For an application-only upgrade, run `docker compose up -d --build --wait api web` with the same settings overlay as your current deployment. If you use `config/local`, run `docker compose -f compose.yaml -f compose.override.yaml -f deployment/local/compose.settings.yaml up -d --build --wait api web` instead. This interrupts API requests.

The private `workstation-credentials` volume holds `workstation.key`. Only the provisioner currently receives it. The API sees only `client-registry/workstation.json` through a read-only volume. On Windows, use `./scripts/platform.ps1 Start -ProvisionWorkstation` for a new deployment, or `./scripts/setup-workstation.ps1` after an application-only upgrade or rotation. The opt-in installer restricts the dedicated `%LOCALAPPDATA%\\HomeAssist` directory and key file to the current Windows user. It mounts a temporary staging directory into the provisioner, verifies the key against its active grant and installs the key without printing it. The installer replaces the previous local file. Keep other files out of this directory. A revoked copy on disk cannot authenticate.

For [browser pairing](../development/README.md#browser-satellite), generate a separate one-time code. Browser sessions end on API restart. Satellite rotation and revocation do not terminate independently paired browser sessions. Never print the key or place it in shell arguments, browser storage, logs or version control.

Run these operations individually as a trusted Docker operator. Check current state without printing credentials with `docker compose run --rm --no-deps provision`. This creates an identity if both files are absent.

| Operation                                                     | Command                                                                                |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Revoke access, including across restarts                      | `docker compose run --rm --no-deps provision node scripts/provision-client.mts revoke` |
| Replace the key and enable access, including after revocation | `docker compose run --rm --no-deps provision node scripts/provision-client.mts rotate` |

- If a key is missing or mismatched and the registry is valid, confirm the identity should be active before rotating. Revoke it instead if access should remain disabled.
- If the registry is missing or invalid, keep the API offline and restore a trusted registry backup. Reapply revocations and rotate authorized keys before restart. Never delete both volumes as a recovery shortcut.
- An interrupted job can leave a `.provisioning` lock directory. Verify no provisioner is running and inspect volume integrity before an operator clears that empty lock. Retry the state check before rotating.

## Local containers

The API health check uses `GET /api/health` and stays independent of inference, speech and HAOS. To test read-only HAOS access use the [host API procedure](../development/api.md). The base deployment has no Home Assistant credentials or API egress. The [household override](#integrated-household-api) changes both.

Compose includes an unpublished [Ollama service](../infrastructure/README.md#ollama). Check [GPU requirements](#ollama-runtime) before startup. The stack starts without an installed model. For [local chat](../development/README.md#local-chat), configure an installed model before startup.

Use Docker Desktop in Linux container mode on Windows or Docker Engine with Compose on Linux. Run from the repository root. The initial build needs registry access. No credentials or local environment file are required. Stop any host web server on port 4200 or set `WEB_PORT` in an ignored `.env` file.

```powershell
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
docker compose ps
./scripts/test-compose.ps1
docker compose logs --tail 50 api web
docker compose stop
docker compose start --wait
docker compose down
```

Open [Assistant Web](http://127.0.0.1:4200/) and [the API through Vite](http://127.0.0.1:4200/api) before stopping services. Adjust the port if overridden. Without PowerShell, check the web page and run `curl -fsS http://127.0.0.1:4200/api`. Expect a JSON message containing `Hello API`.

The automatic [local override](../../compose.override.yaml) mounts only the two source directories read-only and enables polling for edits on Windows. Rebuild after changing dependencies, configuration or files outside those directories. Use `docker compose -f compose.yaml up --build --wait` for an image-only run. See the [host workflow](../development/README.md#applications) to run either application outside Docker.

If `/api` responds but `/api/docs` returns 404, the running API may still be serving an older build. Shared contracts and TypeScript path mappings are copied into the image. Rebuild just the API with `docker compose up -d --build --no-deps --wait api`. If the settings overlay is active, use the [overlay command](../infrastructure/configuration.md#enable-docker-settings) to preserve it. Run `./scripts/test-compose.ps1` to verify both discovery URLs through the web proxy.

Use `stop` to pause development. Ordinary `down` removes containers and networks but keeps named volumes. Avoid volume removal and pruning. The development volumes include Nx caches and persistent model data.

### Integrated household API

This optional deployment migrates a [provisioned single-light satellite](../development/satellite.md) with a separate reader and writer. It keeps HAOS independently managed. Use the official Home Assistant MCP main URL with read-only Device control and one exposed light. The browser and terminal reach the same API through the loopback web proxy. General chat and speech continue to use private Docker services.

1. Verify the existing grants in `private/satellite.env`. The migration expects a matching approved and writable light, MCP and browser reads enabled, `private/ha.token`, and `reader.key`, `writer.key` and the terminal registry under `private/satellite/`. Browser writes retain their own flag and default to disabled. Protect this directory with local file permissions.
2. Run `node scripts/prepare-household.mts --select-reads` once to pin the verified LAN address and copy only the selected settings into ignored `private/compose-haos.env`. Omit the flag for deterministic routing. The helper refuses to overwrite existing settings. It does not provision credentials. Check that the address belongs to your HAOS machine before enabling access. Use a DHCP reservation and recheck it after network changes. An outdated address could send the token to the wrong LAN device over HTTP.
3. With the supporting services already running, recreate just the API and web services using these commands. The standard platform script also detects this file. Its normal Start skips existing containers, so use the targeted command when migrating.

```powershell
$base = @('compose', '-p', 'home-assist', '-f', 'compose.yaml', '-f', 'compose.override.yaml')
if (Test-Path -LiteralPath config/local) { $base += @('-f', 'deployment/local/compose.settings.yaml') }
if (Test-Path -LiteralPath scripts/speech-gpu.local) { $base += @('-f', 'deployment/local/compose.speech-gpu.yaml') }
docker @base -f deployment/local/compose.household.yaml up -d --build --no-deps --wait api web
```

4. [Re-pair the browser](../development/README.md#browser-satellite). After operator approval for a read, verify the named light in the browser and terminal. Stop the separate satellite host after verification. Run the terminal with `pnpm satellite:chat` using the configured web port. If the web port is customized, set WEB_PORT in the terminal environment too.

The override mounts the Home Assistant token, reader key, writer key and terminal hash registry read-only. It binds the API to the internal application interface. The API also joins an outbound bridge with general egress. No additional port is published. Inference and speech remain internal. See [ADR-0019](../adr/0019-local-mcp-providers.md).

The generated file is a startup snapshot. Changes to the original satellite environment file do not propagate. Set `ASSISTANT_MCP_SELECTION=false` in the snapshot to disable model selection. Change browser grants there and recreate the API to apply changes. Terminal grants still use the original registry and are checked on each turn. Keep using the platform script for subsequent deployments. Plain Compose recreation without the overrides drops the integration.

For rollback, move the generated file to a protected backup location under `private/`, then run `docker @base up -d --no-deps --wait api web` using the base arguments above. Start the legacy host only if household access is still wanted. Re-pair after replacing the API.

### Ollama runtime

Docker mode requires Compose 2.30 or newer and NVIDIA GPU access from Linux containers. On Windows use the [Docker Desktop WSL2 GPU backend](https://docs.docker.com/desktop/features/gpu/). Set `OLLAMA_CHAT_MODEL` in the ignored root `.env` to the full name of a local model. Use the following commands from the repository root.

```powershell
docker compose stop ollama
./scripts/ollama.ps1 Import
docker compose up -d --wait ollama api web
./scripts/setup-workstation.ps1
./scripts/ollama.ps1 List
./scripts/ollama.ps1 Verify
./scripts/ollama.ps1 Status
```

Import reads `OLLAMA_MODELS` or `~/.ollama/models`. Use `-Source` for another models directory. Finish downloads first and allow space for a second copy. The helper copies local blobs, metadata and manifests into `home-assist_ollama-models`. It skips verified matches, rejects conflicting files and leaves previously verified files intact on failure. Resolve conflicts before retrying. To add a model, explicitly obtain it in the native store and repeat the import. The isolated server cannot pull models from the internet.

List shows installed models. Verify checks GPU visibility and reports availability and readiness through the authenticated web proxy. Status shows GPU use and remaining residency. On API startup, watch for the structured `inference.warmup` event in API logs. Startup checks retry connection failures for a limited time. A failed warm-up leaves the API live and subsequent chats can load the model. A chat arriving during warm-up waits within its own deadline. Cancelling that chat leaves the shared warm-up running.

The first request after eviction can still be slower. See [Ollama settings](../infrastructure/README.md#ollama) to change the idle window or disable automatic warm-up.

### Speech services

Speech is opt-in. The initial setup downloads the pinned CPU images and the configured speech models. Review [model and resource settings](../infrastructure/README.md#wyoming-speech) first. From the repository root on Windows, run:

```powershell
./scripts/setup-speech.ps1
docker compose --profile speech up -d --build --wait api web
node --env-file-if-exists=.env scripts/test-speech.mjs
```

Add `COMPOSE_PROFILES=speech` to the ignored root `.env` to include the services in ordinary Compose and platform commands. If you already use profiles, append `speech` to the comma-separated list. Recreate the API once with the command above for an existing Phase 4 installation.

The [setup script](../../scripts/setup-speech.ps1) temporarily isolates the two engines from the API while allowing model downloads. It stops them before restarting them with the normal offline configuration. For a shell without PowerShell, run the equivalent commands below. Stop the setup services even if a download fails. Retry setup before enabling offline startup.

```sh
docker compose -f compose.yaml -f deployment/local/compose.speech-setup.yaml --profile speech up -d --no-deps --wait --wait-timeout 300 whisper piper
docker compose -f compose.yaml -f deployment/local/compose.speech-setup.yaml --profile speech stop whisper piper
docker compose --profile speech up -d --no-deps --wait --wait-timeout 180 whisper piper
```

Repeat setup after changing models. Inspect health with `docker compose --profile speech ps`. To disable speech, stop both services with `docker compose --profile speech stop whisper piper` before removing the profile from your environment. Volumes survive shutdown. The setup does not modify Home Assistant.

### NVIDIA speech acceleration

After CPU setup, enable the speech profile in `.env` and verify NVIDIA GPU access in Docker Desktop Linux containers. The optional images require a CUDA 13 capable driver and several GB of downloads. The build uses the pinned Wyoming images and NVIDIA libraries from PyPI. It leaves the voice and recognition model unchanged.

```powershell
$gpu = @('compose', '-f', 'compose.yaml', '-f', 'deployment/local/compose.speech-gpu.yaml', '--profile', 'speech')
docker @gpu build whisper piper
docker @gpu up -d --no-deps --wait whisper piper
./scripts/test-speech-gpu.ps1
New-Item -ItemType File -Path scripts/speech-gpu.local
```

Create the ignored marker once after verification. The platform and speech setup scripts use it for offline startup. Direct Compose commands ignore it, so use the same GPU override when recreating speech containers. Platform Refresh rebuilds images without cache. Speech setup still uses CPU containers on the download network.

The first request can take several seconds after startup. The verification script sends synthetic inputs and checks loaded CUDA libraries in both engines. Run it again for warm timings. If resources are constrained, remove the marker and run `docker compose --profile speech up -d --no-deps --wait whisper piper` to restore CPU speech with existing volumes.

### Browser wake models

Run `node scripts/setup-wake.mjs` on the workstation before first use. The script downloads and verifies the mel, embedding and Hey Jarvis ONNX files from [openWakeWord v0.5.1](https://github.com/dscripka/openWakeWord/releases/tag/v0.5.1). Repeating the command verifies existing digests without downloading again. If verification fails, review and move the mismatched artifact aside before rerunning. The [upstream project](https://github.com/dscripka/openWakeWord#license) licenses its code under Apache 2.0 and the pretrained weights under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Review the noncommercial and redistribution terms before distributing a build.

The models stay in the ignored `apps/assistant-web/public/wake/` folder. The development override mounts the web public directory read-only. Use the same Compose overrides as your current deployment to rebuild only web with `up -d --no-deps --build web`. Keep the household override when enabled. With a static web deployment, run setup before building the web app so Vite copies the assets. Serve the ONNX files, worklet and WASM bundle from the same origin. Normal operation requires no internet. Visible speech-enabled Assistant and Satellite pages start listening automatically with microphone permission. Select the microphone beside the message field to stop listening. Select the slashed microphone to resume. This choice persists across reloads. Remove the locally installed model directory from web hosting to disable detection across clients.

### Network limitations

The development server listens on host loopback only. Docker Desktop runs Linux containers inside a VM. Reaching a device by IP does not establish multicast or mDNS discovery. Check IPv6 routing, multicast and firewall rules separately before testing Matter or local device discovery. Do not expose the development server to the LAN to work around discovery failures.

## Home Assistant Container

Run the [automation project](../../deployment/local/compose.home-assistant.yaml) separately from the development applications. Its project name, network and volume are independent. Keep the default project names and avoid overriding them with `-p` or `COMPOSE_PROJECT_NAME`. The first start needs registry access. No owner credentials are required to start the container.

```powershell
docker compose -f deployment/local/compose.home-assistant.yaml config --quiet
docker compose -f deployment/local/compose.home-assistant.yaml up -d --wait --wait-timeout 300
docker compose -f deployment/local/compose.home-assistant.yaml ps
```

Open [Home Assistant](http://127.0.0.1:8123/) on this workstation. Anyone who can access the unclaimed instance could register the owner, so complete [onboarding](https://www.home-assistant.io/getting-started/onboarding/) promptly on a trusted host.

1. Create the owner account with a unique password stored in a password manager. Enable multifactor authentication in the profile after signing in.
2. Confirm the location, units and time zone privately. The container defaults to `America/Toronto`. Set `TZ` before startup to override it. Check the application time zone separately in settings.
3. Skip optional cloud services and device enrollment. Follow the [API checks](../infrastructure/README.md#home-assistant-access) after onboarding.

Use `docker compose -f deployment/local/compose.home-assistant.yaml stop` for a planned outage and repeat the startup command to resume. Stopping the application stack with plain `docker compose down` leaves this project running. The [Docker Desktop discovery limitations](#network-limitations) apply to this bridge network. The container has no privileged mode, host network or hardware mounts.

### Backup and recovery

The named volume `home-assist-automation_config` holds live configuration, authentication and history under `/config`. Compose mounts the repository's `backups/home-assistant/` directory at `/config/backups` so local backup archives are accessible on the host. Git and Docker build contexts exclude `backups/`. Restrict access to this directory and keep an independent copy outside the checkout.

Before applying this mount to an older installation, copy any existing archives out of the container first. The mount hides files previously stored at that path in the named volume. Apply the change with `docker compose -f deployment/local/compose.home-assistant.yaml up -d --wait --wait-timeout 300 home-assistant`. This briefly interrupts Home Assistant.

1. In **Settings → System → Backups**, enable local storage, save the emergency kit separately and configure [automatic backups](https://www.home-assistant.io/common-tasks/general/backups/). Create a manual backup and confirm a `.tar` file appears in `backups/home-assistant/`. Keep an encrypted copy off the workstation. Treat downloads as sensitive even if the stored backup was encrypted.
2. For a recovery rehearsal, start the pinned image with an empty volume on an isolated host with no access to household devices. Leave the original volume intact. Choose backup restoration on the welcome screen, upload the backup and supply the key if requested.
3. Verify sign-in, configuration, timezone and read-only API access. Avoid running two restored automation instances against live devices. Before switching hosts, stop the old instance and retain its volume for rollback.

## Home Lab Deployment

The production target is a dedicated Linux-based home lab running containerized services.

The intended environment includes:

- Managed network infrastructure.
- Segmented server, trusted client, IoT, and security networks.
- UPS-backed essential services.
- Dedicated local storage for active application data.
- NAS-backed configuration and data backups.
- Local AI inference hardware.
- Secure access from distributed assistant satellites.
- Centralized monitoring and diagnostics.

Docker Compose is the initial production orchestration platform.

Kubernetes and distributed infrastructure are not initial requirements.

## Docker browser satellite

Use Docker Desktop on the workstation to serve the paired web satellite. The browser owns the microphone and speaker. Local containers provide the API, models and speech services. Keep the page visible. No USB passthrough, new ports or device OS are required.

1. Follow [browser wake models](#browser-wake-models) and the existing speech setup. With an external HAOS VM keep the external provider marker described above.
2. From the repository root run `./scripts/platform.ps1 Start`. This preserves running services and the configured overlays. Run `./scripts/test-compose.ps1 -Satellite` to check the loopback binding, API, OpenAPI, page, worklet and all three served model digests. This check uses no microphone, downloads no new models and issues no household requests.
3. Open [Satellite](http://127.0.0.1:4200/satellite) using the configured web port. [Sign in each browser profile separately](../development/satellite.md#browser-sign-in). Enable voice if needed and allow microphone access. Use separate profiles for two simulated clients. Tabs within a profile share the pairing cookie.
4. After losing the API connection, check connectivity and re-pair if the API restarted. Check device state before issuing another command. The client does not replay failed turns. If a microphone is unplugged, reconnect it, select the input in Settings and resume listening. A hidden tab releases audio.
5. To stop just the UI, close the page and run `docker compose stop web`. To resume the same container use `docker compose start web`. For upgrades run the platform Refresh action during a maintenance window. It rebuilds the stack and invalidates pairings. For rollback use the previous reviewed release with its matching lockfile, sources, local overlays and verified model assets, then rebuild and rerun the satellite check. Preserve all named volumes. Development source bind mounts mean an older image alone is insufficient.

Dedicated hardware, unattended boot and off-host clients remain skipped pending a device decision. Do not publish the browser or API on the LAN.

## Assistant database

For Phase 13 upgrades, verify a current backup and apply migration 0004 using the runner below before rebuilding the API and web services. This adds account activity retention and optional troubleshooting. Existing deployments remain unchanged until upgraded. After a restore, check consent and deletion requests before resuming traffic as the snapshot may predate withdrawal.

PostgreSQL is part of the `home-assist` project. The persistence overlay activates the database and connects the authenticated API to its internal network. Once configured, `./scripts/platform.ps1 Start`, `Stop` and `Refresh` manage it alongside the other services. Use the platform script to preserve all local overlays. The API can operate without it. For development checks use [the disposable database test](../development/README.md#isolated-database-test).

For a persistent instance, prepare the three [secret files](../infrastructure/README.md#assistant-database). The following PowerShell example creates new files with exclusive writes. Protect the private directory before running it. For an existing installation, preserve the admin and runtime files. If upgrading from migration 0002, change the list to `['backup']` to create only the new key. Take a manual backup before upgrading. Create the automatic archive directory with access limited to the operator and the backup container user (UID 999 on Linux).

```powershell
node -e "const fs=require('node:fs'); fs.mkdirSync('private',{recursive:true,mode:0o700}); for(const role of ['admin','runtime','backup']) fs.writeFileSync('private/postgres-'+role+'.key',require('node:crypto').randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'})"
```

From the repository root, start just the database and explicitly apply reviewed migrations. New installations use the project-scoped `home-assist_assistant-data` volume. For an existing installation, verify a backup and stop the original database before reusing its volume. Keep `ASSISTANT_DB_VOLUME` set to the exact existing volume name and `ASSISTANT_DB_EXTERNAL=true` in the ignored root `.env`. For example, migrated installations may still use `home-assist-storage_assistant-data`. This is a volume name only. Never attach a volume to two running database servers.

```powershell
New-Item -ItemType Directory -Force backups/postgres/automatic | Out-Null
$storage = @('-p', 'home-assist', '-f', 'compose.yaml', '--profile', 'persistence')
docker compose @storage up -d --wait postgres
if ($LASTEXITCODE) { throw 'Database startup failed' }
docker compose @storage exec -T --user postgres postgres sh /opt/assistant/apply.sh
if ($LASTEXITCODE) { throw 'Check the migration error before proceeding' }
docker compose @storage up -d --no-deps --wait postgres-backup
if ($LASTEXITCODE) { throw 'Check the backup service logs and folder permissions' }
```

The runner checks the recorded checksum before skipping a previously applied version. It stops on a mismatch or a gap before a new version. Investigate failures and recover the original SQL before retrying. Use `docker compose @storage stop postgres-backup postgres` to stop the service and retain its volume.

### Connect the authenticated API

Start and migrate the database service first. Compose creates `home-assist_storage` for the API and database. Use the integrated [Home Assistant sign-in](#home-assistant-satellite-sign-in) deployment. This activation enables retention immediately and ends API sessions. Review [storage limits and privacy](../development/README.md#history-and-memory) before activation.

```powershell
$files = @('-p','home-assist','-f','compose.yaml','-f','compose.override.yaml')
if (Test-Path config/local) { $files += @('-f','deployment/local/compose.settings.yaml') }
if (Test-Path scripts/speech-gpu.local) { $files += @('-f','deployment/local/compose.speech-gpu.yaml') }
$files += @('-f','deployment/local/compose.household.yaml','-f','deployment/local/compose.identity.yaml','-f','deployment/local/compose.persistence.yaml')
docker compose @files up -d --build --no-deps --force-recreate --wait api
if ($LASTEXITCODE) { throw 'Verify API logs and the storage network' }
if (!(Test-Path private/persistence.local)) { New-Item -ItemType File private/persistence.local }
```

Sign in again to review records. If PostgreSQL is unavailable, personal record operations fail and history saves may be missed. Local chat and device control can continue. For rollback, move the marker outside the discovery path and recreate the API without the persistence overlay. Existing data remains in the volume. Expired rows are hidden by PostgreSQL and purged at API startup and hourly. Stopping the API pauses cleanup.

### Scheduled backups

The `postgres-backup` service creates a compressed PostgreSQL archive at startup if missing, then checks every 15 minutes for the current UTC date. It keeps the latest seven successful daily files under `backups/postgres/automatic`. It stages one dump at a time, limits each to 128 MiB, reads the archive through `pg_restore` before publishing it, and prunes only files matching `assistant-auto-YYYYMMDD.dump` after success. Reserve 1 GiB for seven files plus staging. Manual archives outside this directory have separate retention. The worker does not backfill days while stopped.

Use `docker compose @storage ps postgres-backup` and `docker compose @storage logs --tail 20 postgres-backup` to check status. A failed job marks the worker unhealthy and retries on the next check. Check free disk space, file permissions, role grants and database connectivity. The health check tracks the last successful archive check. It cannot replace a restore drill. For a second snapshot on the same day use the manual procedure below.

Archives include personal data, including signed-in voice requests from migration 0005 onward, and are unencrypted. Protect the directory, including any expired or deleted records still present in older dumps. A local archive on the same workstation does not protect against host loss. Use a protected, separately backed-up location via `ASSISTANT_DB_BACKUP_DIR` if needed. Avoid using a shared folder that other processes can modify.

### Backup and restore drill

Keep database archives separate from Home Assistant backups. The example uses Docker copy to preserve binary archives in Windows PowerShell. Keep copies in protected storage, restrict access, and remove expired copies under your retention policy. Back up role secrets separately.

```powershell
New-Item -ItemType Directory -Force backups/postgres | Out-Null
$archive = 'assistant-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump'
docker compose @storage exec -T --user postgres postgres pg_dump -Fc -f "/tmp/$archive" assistant
if ($LASTEXITCODE) { throw 'Backup failed' }
docker compose @storage cp "postgres:/tmp/$archive" "backups/postgres/$archive"
if ($LASTEXITCODE) { throw 'Could not copy archive' }
docker compose @storage exec -T --user postgres postgres unlink "/tmp/$archive"
```

Restore only a trusted archive into a **new** database on a separate recovery project. Use the same pinned image with a unique project and verify that the recovery volume is isolated before starting it. The example bypasses local `.env` settings to avoid inheriting the live volume name. Use a protected operator workstation with the default credential files. The restore includes the schema, data, migration ledger and permissions. Roles are cluster-level objects and must already exist.

```powershell
$project = 'assistant-recovery-' + [guid]::NewGuid().ToString('N')
# For an automatic backup, set $archive to its filename and use the automatic directory.
$source = "backups/postgres/$archive"
$recovery = @('--env-file', '.env.example', '-p', $project, '-f', 'compose.yaml', '--profile', 'persistence')
$volume = (docker compose @recovery config --format json | ConvertFrom-Json).volumes.'assistant-data'
if ($volume.external -or $volume.name -ne "${project}_assistant-data") { throw 'Unexpected recovery volume' }
docker compose @recovery up -d --wait postgres
if ($LASTEXITCODE) { throw 'Recovery startup failed' }
docker compose @recovery exec -T --user postgres postgres sh /opt/assistant/apply.sh
if ($LASTEXITCODE) { throw 'Recovery role setup failed' }
docker compose @recovery cp "$source" "postgres:/tmp/$archive"
if ($LASTEXITCODE) { throw 'Could not stage archive' }
docker compose @recovery exec -T --user root postgres chown postgres:postgres "/tmp/$archive"
if ($LASTEXITCODE) { throw 'Could not set archive owner' }
docker compose @recovery exec -T --user postgres postgres chmod 600 "/tmp/$archive"
if ($LASTEXITCODE) { throw 'Could not restrict archive access' }
docker compose @recovery exec -T --user postgres postgres createdb restored
if ($LASTEXITCODE) { throw 'Recovery requires a new database' }
docker compose @recovery exec -T --user postgres postgres pg_restore --single-transaction --exit-on-error -d restored "/tmp/$archive"
if ($LASTEXITCODE) { throw 'Restore failed' }
docker compose @recovery exec -T --user postgres postgres psql -X -d restored -c 'SELECT version, filename FROM assistant.migrations ORDER BY version'
docker compose @recovery exec -T --user postgres postgres unlink "/tmp/$archive"
```

Check row counts and permissions against the backup source before any cutover. Reapply later deletion and expiry decisions before allowing access. A restore drill never replaces the current database.
