# Service configuration

Keep reproducible service configuration in the root `infrastructure/` directory as services are introduced. Store credentials separately and direct generated state to named volumes or the ignored root `runtime/` directory. Never place a live Home Assistant configuration directory under source control.

## Development services

[Compose](../../compose.yaml) runs the API and web scaffolds as the unprivileged Node user. Only the web service publishes a port on host loopback. Set `WEB_PORT` to an available host port (default 4200). Vite uses the server-side `DEV_API_PROXY` setting to forward `/api` to `http://api:3000` on the internal applications network. The API has no external network. For local processes, set the proxy to `http://localhost:3000` if needed. Do not put credentials in proxy URLs.

The [development image](../../deployment/local/Dockerfile) pins Node to the [.nvmrc](../../.nvmrc) version and installs the package manager specified in the root manifest. Update both Node pins together. Use explicit versions or digests for future images. Use independent, bounded HTTP health checks for each service. Verify cross-service communication separately using the [deployment smoke test](../deployment/README.md#local-containers).

## Service plan

The intended local infrastructure consists of:

| Service        | Default port | Deployment                                  |
| -------------- | -----------: | ------------------------------------------- |
| Home Assistant |         8123 | Docker                                      |
| Assistant API  |         3000 | Docker or local development process         |
| Assistant Web  |         4200 | Vite development server (preview uses 4300) |
| Ollama         |        11434 | Native host                                 |
| Whisper        |        10300 | Docker                                      |
| Piper          |        10200 | Docker                                      |
| openWakeWord   |        10400 | Docker, optional                            |
| PostgreSQL     |         5432 | Docker, internal                            |
| MQTT           |         1883 | Docker, optional                            |

The default project includes the two assistant applications. [Home Assistant](../deployment/README.md#home-assistant-container) runs in a separate Compose project. Ollama runs on the host. The remaining services are planned.

## Home Assistant access

The local deployment publishes only `127.0.0.1:8123`. Use the following endpoints from this workstation. Container loopback points to the individual container. The assistant applications currently have no route to Home Assistant through Docker service discovery or a configured access token.

- [REST](https://developers.home-assistant.io/docs/api/rest/) uses a bearer token. An anonymous request to `GET /api/` should return 401. Use `GET /api/states/sun.sun` to check one non-device entity with the default Sun integration.
- [WebSocket](https://developers.home-assistant.io/docs/api/websocket/) uses `ws://127.0.0.1:8123/api/websocket`. Wait for `auth_required`, send an auth message with the token and require `auth_ok`. Send `subscribe_events` for `state_changed` and check for a successful result with the matching ID.

For a one-time test, use a dedicated non-administrator account with access to the Sun entity. In its profile under **Security**, create a long-lived access token. From the repository root run `./scripts/test-home-assistant.ps1` in PowerShell and enter the token at the hidden prompt. Revoke it in the profile immediately afterward, even on failure. Clear the clipboard. Never paste tokens into chat, commands, source files or logs.

The [check](../../scripts/test-home-assistant.ps1) reports subscription acknowledgement and disconnects without waiting for a household event or calling a device service. If the state check fails, verify the Sun integration and account permissions. Keep persistent integration credentials on a trusted backend. A token alone does not enforce device allowlists.

## Ollama

During local development, Ollama runs natively on the host workstation to simplify GPU access.

Containers communicate with the host Ollama instance through:

```text
http://host.docker.internal:11434
```

Host-based development processes may use:

```text
http://localhost:11434
```

Ollama must be configured to accept connections from the intended container network. Access must be restricted through appropriate host firewall rules.

The Ollama API must not be publicly exposed.

Language and vision models are configurable and should be selected according to available hardware, inference performance, and tool-calling capabilities.

## Container configuration examples

Environment-specific configuration must be externalized from application code.

The intended configuration includes:

```dotenv
TZ=America/Toronto

OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_CHAT_MODEL=
OLLAMA_VISION_MODEL=


WHISPER_HOST=whisper
WHISPER_PORT=10300

PIPER_HOST=piper
PIPER_PORT=10200

POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=home_assist
POSTGRES_USER=home_assist
POSTGRES_PASSWORD=
```

These values represent containerized development defaults. Host-based development may require different service addresses.

Actual credentials, tokens, certificates, and household-specific configuration must never be committed to source control.
