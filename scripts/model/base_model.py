"""Fetch only on explicit invocation. Training verifies the local snapshot."""
import argparse
import hashlib
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "private/phase15"
COMMON = {
    "generation_config.json": "e558847a8b4402616f1273797b015104dc266fe4b520056fca88823ba8f8ebe6",
    "LICENSE": "832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e",
    "merges.txt": "599bab54075088774b1733fde865d5bd747cbcc7a547c5bc12610e874e26f5e3",
    "tokenizer.json": "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539",
    "tokenizer_config.json": "5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583",
    "vocab.json": "ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910",
}


@dataclass(frozen=True)
class Snapshot:
    model: str
    revision: str
    folder: Path
    min_gib: int
    config_hash: str
    weights_hash: str

    @property
    def files(self):
        return {**COMMON, "config.json": self.config_hash,
                "model.safetensors": self.weights_hash}


MODELS = {
    "0.5b": Snapshot(
        "Qwen/Qwen2.5-0.5B-Instruct", "7ae557604adf67be50417f59c2c2f167def9a775",
        WORK / "base", 8,
        "18e18afcaccafade98daf13a54092927904649e1dd4eba8299ab717d5d94ff45",
        "fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe",
    ),
    "1.5b": Snapshot(
        "Qwen/Qwen2.5-1.5B-Instruct", "989aa7980e4cf806f80c7fef2b1adb7bc71aa306",
        WORK / "base-1.5b", 12,
        "98d2ff8cc47488d08a2b0b3acf4eb99ef210779b42bd48605f6b8e36acdbf670",
        "dd924a11b4c220f385b51ffa522daea7c9f3d850e31b162bb5661df483c6d3ee",
    ),
}


def verify(snapshot):
    for name, expected in snapshot.files.items():
        with (snapshot.folder / name).open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != expected:
                raise ValueError(f"Base model checksum mismatch for {name}")


if __name__ == "__main__":
    from huggingface_hub import hf_hub_download
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", choices=MODELS, default="0.5b")
    snapshot = MODELS[parser.parse_args().model]
    for filename in snapshot.files:
        if not (snapshot.folder / filename).exists():
            hf_hub_download(snapshot.model, filename, revision=snapshot.revision,
                            token=False, local_dir=snapshot.folder)
    verify(snapshot)
