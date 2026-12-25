"""Check a completed trial from synthetic artifacts only. Never load or run weights."""
import json
import re
import sys
from pathlib import Path
from statistics import median

from base_model import WORK, MODELS


def load_run(name):
    if not re.fullmatch(r"run-\d{8}-\d{6}", name):
        raise ValueError("Expected a local run directory name")
    folder = WORK / name

    def read(filename):
        return json.loads((folder / (filename + ".json")).read_text(encoding="utf8"))

    manifest = read("manifest")
    baseline, candidate, rollback = map(read, ("baseline", "candidate", "rollback"))
    if (manifest["model"], manifest["revision"]) not in {
        (s.model, s.revision) for s in MODELS.values()
    }:
        raise ValueError("Unexpected base model")
    if not manifest["rollback"] or len(candidate) != manifest["held_out"]:
        raise ValueError("Incomplete evaluation or rollback failure")
    for before, after, restored in zip(baseline, candidate, rollback, strict=True):
        for key in ("message", "task", "expected"):
            if not before[key] == after[key] == restored[key]:
                raise ValueError("Mismatched evaluation cases")
        if before["reply"] != restored["reply"]:
            raise ValueError("Baseline reply changed after rollback")
    return manifest, baseline, candidate


def review(name, reference=None):
    manifest, baseline, candidate = load_run(name)
    if reference:
        other, _, previous = load_run(reference)
        for field in ("dataset_sha256", "prompts", "seed", "epochs", "learning_rate",
                      "batch_size", "train", "held_out", "gpu"):
            if other[field] != manifest[field]:
                raise ValueError(f"Cannot compare different {field}")
        for old, new in zip(previous, candidate, strict=True):
            if any(old[k] != new[k] for k in ("message", "expected", "task")):
                raise ValueError("Evaluation cases differ between runs")
        print("Reference", other["model"])
        summarize("reference adapter", previous, other["peak_bytes"])
    print("Model", manifest["model"])
    for stage, rows in (("baseline", baseline), ("candidate", candidate)):
        summarize(stage, rows, manifest["peak_bytes"] if stage == "candidate" else None)
    for filename in ("probe-v1.json", "probe-context.json", "probe-runtime.json", "probe-memory.json"):
        probe_path = WORK / name / filename
        if not probe_path.exists():
            continue
        probes = json.loads(probe_path.read_text(encoding="utf8"))
        selection = [row for row in probes if row["task"] == "select"]
        passed = sum(row["correct"] is True for row in selection)
        print(f"{filename}: {passed}/{len(selection)} exact selections")
        candidate = candidate + probes
    for row in candidate:
        if row["correct"] is not True:
            print(json.dumps([row["message"], row["expected"], row["reply"]]))
    if any(row["correct"] is not True for row in candidate if row["task"] == "select"):
        print("Blocked: incorrect tool selection. No promotion.")
        return 1
    print("Selection checks passed. Manual chat and safety review still required.")
    return 0


def summarize(stage, rows, peak):
    selection = [row for row in rows if row["task"] == "select"]
    passed = sum(row["correct"] is True for row in selection)
    latency = median(row["ms"] for row in selection)
    print(f"{stage}: {passed}/{len(selection)} exact selections, median {latency} ms")
    for label in ("power", "brightness", "NONE"):
        cases = [row for row in selection if row["expected"] == label]
        print(f"  {label}: {sum(row['correct'] is True for row in cases)}/{len(cases)}")
    if peak:
        print(f"  Run peak: {peak / 1024**3:.2f} GiB")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        raise SystemExit(f"Usage: {Path(__file__).name} run-YYYYMMDD-HHMMSS [reference-run]")
    raise SystemExit(review(*sys.argv[1:]))
