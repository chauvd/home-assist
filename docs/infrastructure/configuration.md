# Configuration lifecycle

[ADR-0008](../adr/0008-configuration.md) defines the configuration boundary. Environment-only startup remains the default. Editing `.env` does not change a running process.

## Who owns each setting?

| Owner                         | Examples                                                                            | How changes take effect                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Compose and platform script   | Web port, speech profile, Docker or external Home Assistant, networks               | Reconcile affected services explicitly. Leave an external HAOS VM under its own management.                           |
| API startup environment       | Bind address, port, provider endpoints, Ollama model and concurrency, settings path | Restart the host process or recreate the API container with updated inputs.                                           |
| Trusted backend secret source | Operator key, reader key and Home Assistant token                                   | Rotate independently and replace the consuming process. Never include values in JSON, browser bundles or diagnostics. |
| API settings file             | Timeouts, light verification and intent aliases                                     | Explicit reload or API restart.                                                                                       |
| Speech service deployment     | Whisper model and language, Piper voice                                             | Provision missing assets explicitly and recreate affected services.                                                   |
| Home Assistant                | Devices, areas, states, automations                                                 | Manage through Home Assistant. Keep assistant permissions under separate backend control.                             |

The [lighting writer](../development/api.md#optional-lighting-writer) key and allowlists are startup-only backend settings. Keep personal preferences separate from operator settings. A future settings screen should receive only purpose-specific, authorized fields through the API.

## Initialize once

From the workspace root on a trusted workstation, run the following commands.

```powershell
pnpm settings init
pnpm settings validate config/local/assistant.json
```

Initialization creates the ignored `config/local` directory with a copy of the [example](../../config/assistant.example.json) and a randomly generated `operator.key`. It refuses to overwrite an existing directory. Restrict directory permissions to the operator and API account, especially on Windows where inherited ACLs apply. Keep backups outside the mounted directory. Never put credentials in JSON.

Associate the [editor schema](../../config/assistant.schema.json) through editor settings. Use `pnpm settings schema` to print the schema after changing the shared limits. The UTF-8 file must be at most 64 KiB and declare `schemaVersion` 1. The following integer fields are optional. The file also accepts [command aliases](#command-aliases).

| Field                            | Default |    Range | Environment override         |
| -------------------------------- | ------: | -------: | ---------------------------- |
| `inference.timeoutMs`            |  180000 | 1–300000 | `OLLAMA_TIMEOUT_MS`          |
| `speech.timeoutMs`               |   30000 | 1–120000 | `SPEECH_TIMEOUT_MS`          |
| `lighting.verificationTimeoutMs` |    5000 | 100–8000 | `LIGHT_VERIFY_TIMEOUT_MS`    |
| `lighting.pollIntervalMs`        |     250 | 100–2000 | `LIGHT_VERIFY_INTERVAL_MS`   |
| `lighting.brightnessTolerance`   |       2 |      0–5 | `LIGHT_BRIGHTNESS_TOLERANCE` |

The polling interval cannot exceed the verification timeout. Tolerance uses Home Assistant brightness units (0–255). Set it to zero for an exact match. Reloads apply to the next command. For the separate satellite host, set `ASSISTANT_CONFIG_FILE=config/local/assistant.json` or the overrides in `private/satellite.env`. Restart that host after changing environment settings.

Explicit environment overrides win over file fields, then defaults apply. All file fields must validate even when masked. Remove an override and replace the process to give the file control. Offline validation uses the CLI process environment. Use the live plan to see the API's actual overrides.

## Household assistant profile

The optional `assistant` object in `config/local/assistant.json` controls the chat persona. Keep existing sections when editing. For example, a minimal file is

```json
{
  "schemaVersion": 1,
  "assistant": { "name": "Jarvis", "tone": "warm" }
}
```

Names start with a letter and allow letters, combining marks, spaces and hyphens up to 32 characters. Tone accepts `warm`, `concise` or `formal`. The example shows the defaults. Plan and reload to use a new profile on subsequent turns. The wake phrase remains **Hey Jarvis**. Changing the name does not retrain the detector or change the Piper voice.

Try “Hello”, “What can you do?”, “How do I dim the lights?” or “What do you remember about me?”. Use “List lights” and “Dim it to 50 percent” through an authorized satellite. Chat alone has no live state or device access. The chat model decides whether a question fits its household role. It may occasionally answer off-topic questions. The API independently checks device operations. See [the household scope decision](../adr/0014-model-lifecycle.md#household-assistant-profile).

The server supplies the current lighting access and history policy on each chat turn. No profile fields are required. These facts describe configured access, not connectivity or the success of a specific command or save. Review stored entries in Settings under History and memory.

## Command aliases

The workstation API on port 3100 owns command aliases for the terminal and paired browser. The built-in phrases work without a file. Add an optional `intents` object to your existing settings. This example adds phrases without changing permissions.

```json
{
  "schemaVersion": 1,
  "intents": {
    "lights.list": { "aliases": ["show my dimmers", "inventory lamps"] },
    "lights.state": { "aliases": ["look up {entity}"] },
    "lights.brightness.get": { "aliases": ["read the level of {entity}"] },
    "lights.on": { "aliases": ["illuminate {entity}"] },
    "lights.off": { "aliases": ["extinguish {entity}"] },
    "lights.brightness.set": { "aliases": ["adjust {entity} to {percent}"] }
  }
}
```

Each intent accepts up to 16 templates of 120 characters each. Use literal words, spaces, apostrophes and hyphens. Start with a word. Use the placeholders exactly as shown, with a word between the entity and the final percentage. Percentages accept 1 through 100 followed by % or percent, English number words, half brightness or full brightness. The host still resolves each target against the existing light allowlist. Duplicate normalized aliases reject the entire settings update. Conflicting matches ask for clarification. Keep aliases free of secrets because paired lighting clients can read the templates.

For a host with initialized local settings, add the following paths to `private/satellite.env` and restart the host once. The operator key path enables the existing loopback management listener. Omit it to use restart-only settings.

```dotenv
ASSISTANT_CONFIG_FILE=config/local/assistant.json
ASSISTANT_OPERATOR_KEY_FILE=config/local/operator.key
```

Use a second PowerShell terminal in the repository root for subsequent changes. Only use the host management port when it belongs to the intended satellite API.

```powershell
pnpm settings validate config/local/assistant.json
$env:ASSISTANT_OPERATOR_KEY_FILE = (Resolve-Path config/local/operator.key).Path
pnpm settings plan
# Use the revision and digest from the plan after reviewing the changes.
pnpm settings reload <revision> <digest>
```

Reloading the Docker API alone leaves the host unchanged. To remove aliases, delete their entries and repeat the plan and reload. Existing grants and built-in phrases are independent of this setting.

## Enable Docker settings

The [platform script](../../scripts/platform.ps1) includes the [read-only overlay](../../deployment/local/compose.settings.yaml) whenever `config/local` exists. Both files are required. Start preserves running containers. To enable settings on an existing stack, recreate only the API with the overlay. This interrupts current API requests. Ensure any desired providers are already running.

```powershell
docker compose -f compose.yaml -f compose.override.yaml -f deployment/local/compose.settings.yaml up -d --build --no-deps --wait api
docker compose exec -T api pnpm settings status
```

Keep all three Compose files when updating the API directly. The overlay mounts the directory at `/etc/home-assist` in the API alone. No management port is published. The web app and Home Assistant need no changes.

## Enable host settings

For a host-run API, set absolute paths in the shell before starting the API. Omit the operator key variable for startup-only loading. Use the same key path in the CLI shell.

```powershell
$env:ASSISTANT_CONFIG_FILE = (Resolve-Path config/local/assistant.json).Path
$env:ASSISTANT_OPERATOR_KEY_FILE = (Resolve-Path config/local/operator.key).Path
pnpm nx serve assistant-api
```

## Review and apply edits

Save the previous valid file, validate the candidate and replace `assistant.json` atomically. There is no file watcher. A process restart always loads the file on disk. For a host-run API omit `docker compose exec -T api` below.

```powershell
pnpm settings validate config/local/assistant.json
docker compose exec -T api pnpm settings plan
# Substitute the revision and digest returned by the reviewed plan.
docker compose exec -T api pnpm settings reload <revision> <digest>
docker compose exec -T api pnpm settings status
```

Plan lists changed sections and masked fields under `environmentOverrides`. Lighting changes are listed by field. The API rereads its fixed file and rejects a stale revision, changed digest, unknown setting or invalid value as a whole. A no-op keeps the revision. Existing operations retain their deadline and concurrency slot. New operations use the new snapshot.

If reload fails, the prior snapshot stays active. Restore a valid file before restarting because missing or invalid configured files block startup. To roll back a successful change, restore the previous file and repeat plan and reload.

## Operator boundary

Management runs only with a configured key on `127.0.0.1:39741` inside the API's network namespace. Reserve that port on a trusted single-operator host. Use the CLI only when the intended API owns the port. The CLI reads the key locally and uses bearer authentication over loopback. Never forward this port or expose the key to browser code or conversational tools. The operator role is shared by key holders. Structured reload logs record that role, time, revision, outcome and applied sections. Rotate the key by securely replacing the file with 32 random bytes encoded as lowercase hex and restarting the API.
