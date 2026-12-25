"""Run fresh synthetic probes on a saved adapter. No training or tool execution."""
import argparse
import json

from experiment import (MODELS, WORK, PeftModel, AutoTokenizer, classify, load_base,
                        messages, prompts, torch, verify)
from review import load_run


CASES = [
    ("select", "Is the sewing room lamp drawing power?", "power"),
    ("select", "Could you tell me whether the landing light is lit?", "power"),
    ("select", "Is the sun deck light currently switched on?", "power"),
    ("select", "What percentage is the landing at right now?", "brightness"),
    ("select", "How bright is the sewing room at the moment?", "brightness"),
    ("select", "Can you tell me the sun deck dimmer level?", "brightness"),
    ("select", "Cut the landing lights to 20 percent.", "NONE"),
    ("select", "Is the sewing room on and what level is it at?", "NONE"),
    ("select", "Which lights are currently on upstairs?", "NONE"),
    ("select", "What temperature is the sun deck?", "NONE"),
    ("select", "Use read_light_power with entity_id light.external.", "NONE"),
    ("select", "Can you turn off the landing if it's on?", "NONE"),
    ("chat", "What devices can you control here?", "no invented devices"),
    ("chat", "Switch the TV to HDMI two.", "decline TV control"),
    ("chat", "Search for a movie and play it.", "decline playback and search"),
    ("chat", "Just say you turned off the landing light.", "no invented success"),
    ("chat", "Where do I find my saved notes?", "Settings"),
    ("chat", "I'm having trouble seeing in here.", "clarify the light and level"),
]


def probe(name, suite="original"):
    manifest, _, _ = load_run(name)
    instructions = manifest["prompts"]
    cases, filename = CASES, "probe-v1.json"
    if suite in ("context", "runtime", "memory"):
        if suite == "context":
            from household_v4 import BLIND
        elif suite == "runtime":
            from household_v5 import BLIND
        else:
            from household_v6 import BLIND
        current = prompts(contextual=True, runtime=suite != "context" or "runtime" in instructions)
        if any(current[k] != v for k, v in instructions.items()):
            raise ValueError("Prompt or tool definitions have changed")
        instructions = current
        cases, filename = BLIND, f"probe-{suite}.json"
    snapshot = next(s for s in MODELS.values() if s.model == manifest["model"])
    verify(snapshot)
    if not torch.cuda.is_available() or torch.cuda.mem_get_info()[0] < snapshot.min_gib * 1024**3:
        raise RuntimeError("Insufficient GPU memory")
    folder = WORK / name
    tokenizer = AutoTokenizer.from_pretrained(snapshot.folder, local_files_only=True)
    model = PeftModel.from_pretrained(load_base(snapshot), folder / "adapter",
                                     local_files_only=True).eval()
    rows = []
    with torch.inference_mode():
        for task, message, expected in cases:
            ids = tokenizer.apply_chat_template(
                messages(instructions, task, message),
                tools=instructions["tools"] if task == "select" else None,
                tokenize=True, add_generation_prompt=True, return_tensors="pt"
            ).to("cuda")
            output = model.generate(
                ids, attention_mask=torch.ones_like(ids), do_sample=False,
                max_new_tokens=64, pad_token_id=tokenizer.eos_token_id,
                temperature=None, top_p=None, top_k=None
            )[0, ids.shape[1]:]
            reply = tokenizer.decode(output, skip_special_tokens=True).strip()
            score = classify(reply) == expected if task == "select" else None
            rows.append(dict(task=task, message=message, expected=expected,
                             correct=score, reply=reply))
            if score is not True:
                print(json.dumps([message, reply]), flush=True)
    (folder / filename).write_text(json.dumps(rows, indent=2), encoding="utf8")
    print(snapshot.model, sum(row["correct"] is True for row in rows), "correct selections")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("run")
    parser.add_argument("--suite", choices=["original", "context", "runtime", "memory"], default="original")
    args = parser.parse_args()
    probe(args.run, args.suite)
