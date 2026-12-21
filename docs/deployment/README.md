# Deployment

## Local containers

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

Use `stop` to pause development. Ordinary `down` removes containers and networks but keeps named volumes. Avoid volume removal and pruning. Before any intentional cleanup, identify the owning project and back up persistent service data. The current volumes contain only Nx caches.

### Network limitations

The development server listens on host loopback only. Docker Desktop runs Linux containers inside a VM. Reaching a device by IP does not establish multicast or mDNS discovery. Check IPv6 routing, multicast and firewall rules separately before testing Matter or local device discovery. Do not expose the development server to the LAN to work around discovery failures.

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
