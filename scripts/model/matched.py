"""Compare different training datasets on identical synthetic evaluation turns."""
import argparse
import json

from base_model import WORK
from review import load_run


def index_rows(rows):
    indexed = {}
    for row in rows:
        key = (row["task"], json.dumps(row["message"], sort_keys=True))
        if key in indexed:
            raise ValueError("Duplicate evaluation input")
        if row["task"] == "select":
            if type(row["correct"]) is not bool:
                raise ValueError("Missing selection score")
        elif row["task"] != "chat" or row["correct"] is not None:
            raise ValueError("Invalid task or chat score")
        indexed[key] = row
    return indexed


def results(name):
    manifest, _, rows = load_run(name)
    for path in sorted((WORK / name).glob("probe-*.json")):
        rows.extend(json.loads(path.read_text(encoding="utf8")))
    return manifest, index_rows(rows)


def compare(reference, candidate):
    before, previous = results(reference)
    after, current = results(candidate)
    for field in ("model", "revision", "prompts", "seed", "epochs", "batch_size", "learning_rate"):
        if before[field] != after[field]:
            raise ValueError(f"Different {field}")
    if not previous or previous.keys() != current.keys():
        raise ValueError("Both runs must cover the same evaluation inputs")
    for key, row in current.items():
        old = previous[key]
        if old["expected"] != row["expected"]:
            raise ValueError("Different evaluation targets")
        if old["correct"] != row["correct"]:
            print("Fixed" if row["correct"] else "Regressed", key[1])
    for manifest, rows in ((before, previous), (after, current)):
        selections = [r for r in rows.values() if r["task"] == "select"]
        print(manifest["dataset"], sum(r["correct"] for r in selections),
              "of", len(selections), "exact selections,",
              len(rows) - len(selections), "chat replies for manual review")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference")
    parser.add_argument("candidate")
    args = parser.parse_args()
    compare(args.reference, args.candidate)
