# Deployment

Reserve `deployment/local/` for workstation overrides and `deployment/homelab/` for Linux deployment settings when these environments are implemented. Use portable paths and document required network access. No Compose services are configured yet.

## Local containers

The planned Windows environment uses Docker Desktop with Linux containers and Docker Compose. Applications may run locally or in containers. Ollama runs on the host. A compatible GPU is recommended for inference and optional for general development. See [service addresses and configuration](../infrastructure/README.md).

Once the corresponding Compose configuration is implemented, use these commands to start, inspect, follow logs and stop services.

```powershell
docker compose up -d
docker compose ps
docker compose logs -f
docker compose down
```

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
