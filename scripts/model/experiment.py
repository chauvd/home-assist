"""Offline, synthetic-only LoRA experiment. No deployment or tool execution."""
import argparse
import gc
import hashlib
import json
import os
import random
import subprocess
import time

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")

import torch
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, set_seed

from household_v1 import HOLDOUT, TRAIN
from base_model import ROOT, WORK, MODELS, verify

SEED = 1501
BATCH = 4
RATE = 0.0002


def prompts(contextual=False, runtime=False):
    # Import the same tool definitions and prompt builder as the API, without
    # starting Nest or reading the operator's environment or settings.
    source = """
    const { householdPrompt,readInstruction,readTools } = require('./apps/assistant-api/src/app/agent/household-chat.ts');
    const profile={name:'Jarvis',tone:'warm'};
    const grants=Object.fromEntries(['none','read','control'].map(grant=>[grant,householdPrompt(profile,grant)]));
    const runtime=Object.fromEntries(['session','account'].map(retention=>[retention,
      Object.fromEntries(['unknown','none','read','control'].map(access=>
        [access,householdPrompt(profile,access==='unknown'?undefined:access,retention)]))]));
    console.log(JSON.stringify({chat:householdPrompt(profile), grants, runtime,
      select:readInstruction, tools:readTools}));
    """
    result = json.loads(subprocess.check_output(
        ["node", "-e", source], cwd=ROOT, timeout=30
    ))
    if not contextual:
        del result["grants"]
    if not runtime:
        del result["runtime"]
    return result


def messages(instructions, task, text):
    system = instructions[task]
    if task == "chat" and "runtime" in instructions:
        context = text if isinstance(text, dict) else {}
        system = instructions["runtime"][context.get("retention", "session")][context.get("access") or "unknown"]
    history = ()
    if isinstance(text, dict):
        if task != "chat":
            raise ValueError("Tool selection cannot inherit chat context")
        if "runtime" not in instructions and text["access"] is not None:
            system = instructions["grants"][text["access"]]
        history, text = text["history"], text["text"]
        if len(history) % 2:
            raise ValueError("Incomplete history")
    return [{"role": "system", "content": system},
            *[{"role": ("user", "assistant")[i % 2], "content": value}
              for i, value in enumerate(history)],
            {"role": "user", "content": text}]


def target(task, answer):
    if task == "chat" or answer == "NONE":
        return answer
    if answer not in ("power", "brightness"):
        raise ValueError("Unknown label")
    call = {"name": "read_light_" + answer, "arguments": {}}
    return "<tool_call>\n" + json.dumps(call) + "\n</tool_call>"


def classify(text):
    if text == "NONE":
        return "NONE"
    for label in ("brightness", "power"):
        if text == target("select", label):
            return label
    return "invalid"


def load_base(snapshot):
    return AutoModelForCausalLM.from_pretrained(
        snapshot.folder, local_files_only=True, dtype=torch.bfloat16, use_safetensors=True
    ).to("cuda")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", choices=["v1", "v2", "v3", "v4", "v5", "v6"], default="v3")
    parser.add_argument("--model", choices=MODELS, default="0.5b")
    args = parser.parse_args()
    snapshot = MODELS[args.model]
    version = args.version
    splits = ["original"] * len(HOLDOUT)
    if version != "v1":
        from household_v2 import EXTRA, BLIND
        train, tests, epochs = TRAIN + EXTRA, HOLDOUT + BLIND, 8
        splits += ["v2"] * len(BLIND)
        if version in ("v3", "v4", "v5", "v6"):
            import household_v3
            train += household_v3.EXTRA
            tests += household_v3.BLIND
            splits += ["v3"] * len(household_v3.BLIND)
            epochs = 5
    else:
        train, tests, epochs = TRAIN, HOLDOUT, 3
    if version in ("v4", "v5", "v6"):
        import household_v4
        train += household_v4.EXTRA
        tests += household_v4.BLIND
        splits += ["v4"] * len(household_v4.BLIND)
    if version in ("v5", "v6"):
        import household_v5
        # Legacy note-management instructions apply only to connected accounts.
        train = [(task, household_v5.session(text, retention="account")
                  if task == "chat" and isinstance(text, str) and "Settings" in answer
                  else text, answer) for task, text, answer in train]
        train += household_v5.EXTRA
        tests += household_v5.BLIND
        splits += ["v5"] * len(household_v5.BLIND)
    if version == "v6":
        import household_v6
        train += household_v6.EXTRA
        tests += household_v6.BLIND
        splits += ["v6"] * len(household_v6.BLIND)
    verify(snapshot)
    if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
        raise RuntimeError("A local BF16 CUDA device is required")
    if torch.cuda.mem_get_info()[0] < snapshot.min_gib * 1024**3:
        raise RuntimeError(f"Reserve {snapshot.min_gib} GiB of free GPU memory before running")
    def utterances(rows):
        return {(text["text"] if isinstance(text, dict) else text).casefold()
                for _, text, _ in rows}
    if utterances(train) & utterances(tests):
        raise ValueError("Training and evaluation overlap")
    set_seed(SEED)
    instructions = prompts(version in ("v4", "v5", "v6"), version in ("v5", "v6"))
    tokenizer = AutoTokenizer.from_pretrained(snapshot.folder, local_files_only=True)
    base = load_base(snapshot)
    run = WORK / time.strftime("run-%Y%m%d-%H%M%S", time.gmtime())
    run.mkdir()
    print("Run", run.name, flush=True)

    def prefix(task, text):
        return tokenizer.apply_chat_template(
            messages(instructions, task, text),
            tools=instructions["tools"] if task == "select" else None,
            tokenize=True, add_generation_prompt=True
        )

    def evaluate(model, stage):
        model.eval()
        rows = []
        with torch.inference_mode():
            for index, (task, text, label) in enumerate(tests):
                ids = torch.tensor([prefix(task, text)], device="cuda")
                torch.cuda.synchronize()
                start = time.perf_counter()
                output = model.generate(
                    ids, attention_mask=torch.ones_like(ids), do_sample=False,
                    max_new_tokens=64, pad_token_id=tokenizer.eos_token_id,
                    temperature=None, top_p=None, top_k=None
                )[0, ids.shape[1]:]
                torch.cuda.synchronize()
                ms = round(1000 * (time.perf_counter() - start))
                reply = tokenizer.decode(output, skip_special_tokens=True).strip()
                score = classify(reply) == label if task == "select" else None
                rows.append(dict(split=splits[index],
                                 task=task, message=text, expected=label,
                                 reply=reply, correct=score, ms=ms))
        (run / (stage + ".json")).write_text(json.dumps(rows, indent=2), encoding="utf8")
        print(stage, sum(r["correct"] is True for r in rows), "correct selections",
              sum(r["correct"] is False for r in rows), "incorrect", flush=True)
        return [r["reply"] for r in rows]

    baseline = evaluate(base, "baseline")
    model = get_peft_model(base, LoraConfig(
        task_type="CAUSAL_LM", r=8, lora_alpha=16, lora_dropout=0.05,
        target_modules=["q_proj", "v_proj"]
    ))
    model.train()
    optimizer = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=RATE)
    samples = []
    for task, text, answer in train:
        prompt = prefix(task, text)
        response = tokenizer.encode(target(task, answer), add_special_tokens=False)
        response.append(tokenizer.eos_token_id)
        if len(prompt) + len(response) > 512:
            raise ValueError("Sample exceeds training budget")
        samples.append((prompt + response, [-100] * len(prompt) + response))
    for epoch in range(epochs):
        random.shuffle(samples)
        losses = []
        for i in range(0, len(samples), BATCH):
            batch = samples[i:i + BATCH]
            width = max(len(x) for x, _ in batch)
            def padded(col, fill):
                return torch.tensor([row[col] + [fill] * (width - len(row[col]))
                                     for row in batch], device="cuda")
            ids = padded(0, tokenizer.pad_token_id)
            optimizer.zero_grad(set_to_none=True)
            loss = model(input_ids=ids, attention_mask=ids.ne(tokenizer.pad_token_id),
                         labels=padded(1, -100), use_cache=False).loss
            if not torch.isfinite(loss):
                raise ValueError("Training diverged")
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            losses.append(loss.item())
        print("Epoch", epoch + 1, "loss", round(sum(losses)/len(losses), 4), flush=True)
    model.save_pretrained(run / "adapter", safe_serialization=True)
    # Exercise disk reload and rollback without changing the serving model.
    del optimizer, model, base, loss
    gc.collect()
    torch.cuda.empty_cache()
    candidate = PeftModel.from_pretrained(load_base(snapshot), run / "adapter", local_files_only=True)
    evaluate(candidate, "candidate")
    with candidate.disable_adapter():
        restored = evaluate(candidate, "rollback") == baseline
    manifest = dict(model=snapshot.model, revision=snapshot.revision, license="Apache-2.0",
                    dataset="household-" + version, seed=SEED, epochs=epochs,
                    learning_rate=RATE, batch_size=BATCH, train=len(train),
                    held_out=len(tests), gpu=torch.cuda.get_device_name(),
                    peak_bytes=torch.cuda.max_memory_allocated(), rollback=restored,
                    prompts=instructions, promoted=False,
                    dataset_sha256=hashlib.sha256(json.dumps([train,tests]).encode()).hexdigest())
    (run / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
    if not restored:
        raise RuntimeError("Rollback did not reproduce baseline")


if __name__ == "__main__":
    main()
