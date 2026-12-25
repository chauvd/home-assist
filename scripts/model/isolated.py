"""Temporary Docker fixtures. Never attach to a running service or publish a port."""
import contextlib
import http.client
import io
import json
import re
import subprocess
import uuid


def docker(*args, data=None, timeout=120):
    return subprocess.run(["docker", *args], input=data, check=True, timeout=timeout,
                          stdout=subprocess.PIPE).stdout


@contextlib.contextmanager
def fixture(image, volume, mount, options=(), command=()):
    docker("volume", "inspect", volume, "--format", "{{.Name}}")
    name = "phase15-" + uuid.uuid4().hex
    image_id = docker("image", "inspect", image, "--format", "{{.Id}}").decode().strip()
    container = docker("run", "-d", "--rm", "--name", name, "--network", "none",
                       "--gpus", "all", "--log-driver", "none", "--cap-drop", "ALL",
                       "--security-opt", "no-new-privileges",
                       "--mount", f"type=volume,src={volume},dst={mount},readonly",
                       *options, image_id, *command).decode().strip()
    if not re.fullmatch("[a-f0-9]{64}", container):
        raise RuntimeError("Unexpected Docker container ID")
    try:
        yield container, image_id
    finally:
        if docker("ps", "-q", "--no-trunc", "--filter", "id=" + container).strip():
            docker("stop", "-t", "5", container)


class ResponseBytes:
    def __init__(self, data):
        self.data = data

    def makefile(self, *_):
        return io.BytesIO(self.data)


def ollama(container, endpoint, body=None):
    if endpoint not in ("show", "tags", "ps", "chat"):
        raise ValueError("Unexpected endpoint")
    payload = json.dumps(body).encode() if body is not None else b""
    verb = "POST" if payload else "GET"
    header = (f"{verb} /api/{endpoint} HTTP/1.1\r\nHost: localhost:11434\r\n"
              f"Content-Type: application/json\r\nContent-Length: {len(payload)}\r\n"
              "Connection: close\r\n\r\n")
    # Transfer only data on stdin. No prompt or model output enters shell code.
    raw = docker("exec", "-i", container, "bash", "-ec",
                 "exec 3<>/dev/tcp/127.0.0.1/11434; cat >&3; cat <&3",
                 data=header.encode() + payload, timeout=360)
    response = http.client.HTTPResponse(ResponseBytes(raw))
    response.begin()
    if response.status != 200:
        raise RuntimeError(f"Local inference failed: HTTP {response.status}")
    return json.loads(response.read())
