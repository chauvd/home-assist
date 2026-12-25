"""Offline V7 comparison. The router server accepts only fixed fixture indices."""
import hashlib
import json
import multiprocessing
import time

from experiment import (MODELS, WORK, PeftModel, AutoTokenizer, classify, load_base,
                        messages, prompts, torch, verify)
from household_v7 import CHAT, NOTES, RECALL, ROUTING, NARRATION, session
from isolated import fixture, ollama
from review import load_run
from trial_support import present, faithful, recall_score, summarize

DIGEST = "500a1f067a9f782620b40bee6f7b0c89e17ae61f686b92c24933e4ca4b2b8b41"
MODEL = "qwen3:latest"


def serve(pipe, name, instructions):
    snapshot = MODELS["1.5b"]
    verify(snapshot)
    tokenizer = AutoTokenizer.from_pretrained(snapshot.folder, local_files_only=True)
    model = PeftModel.from_pretrained(load_base(snapshot), WORK/name/"adapter",
                                     local_files_only=True).eval()
    with torch.inference_mode():
        while True:
            request = pipe.recv()
            if request == "stop":
                return
            if request == "simulate":
                for key, layer in model.named_modules():
                    if isinstance(layer, torch.nn.Linear) and "lora_" not in key and "lm_head" not in key:
                        groups = layer.weight.view(-1, 64)
                        scale = groups.abs().amax(1, keepdim=True).clamp_min(1e-8)/7
                        groups.div_(scale).round_().clamp_(-7, 7).mul_(scale)
                continue
            ids = tokenizer.apply_chat_template(
                messages(instructions, "select", ROUTING[request][0]), tools=instructions["tools"],
                tokenize=True, add_generation_prompt=True, return_tensors="pt").to("cuda")
            output = model.generate(ids, attention_mask=torch.ones_like(ids), do_sample=False,
                                    max_new_tokens=64, pad_token_id=tokenizer.eos_token_id,
                                    temperature=None, top_p=None, top_k=None)[0, ids.shape[1]:]
            pipe.send((classify(tokenizer.decode(output, skip_special_tokens=True).strip()),
                       torch.cuda.max_memory_allocated()))


def selection(msg):
    calls = msg.get("tool_calls", [])
    if not calls:
        return "NONE" if msg["content"].strip() == "NONE" else "invalid"
    if len(calls) == 1 and not msg["content"].strip():
        fn = calls[0]["function"]
        for label in ("brightness", "power"):
            if fn["name"] == "read_light_"+label and fn["arguments"] == {}:
                return label
    return "invalid"


def main(name):
    manifest, _, _ = load_run(name)
    instructions = prompts(True, True)
    if any(instructions[k] != v for k,v in manifest["prompts"].items()):
        raise ValueError("Prompt drift")
    adapter = WORK/name/"adapter/adapter_model.safetensors"
    folder = WORK/time.strftime("serving-%Y%m%d-%H%M%S")
    folder.mkdir()
    rows = []
    report = dict(adapter=name, sha256=hashlib.sha256(adapter.read_bytes()).hexdigest(),
                  digest=DIGEST, rows=rows, promotion=False, rollback=False)
    def save():
        (folder/"report.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    def record(stage, task, case, start, reply, correct=None, **extra):
        rows.append(dict(stage=stage, task=task, case=case, reply=reply, correct=correct,
                         ms=round((time.perf_counter()-start)*1000, 2), **extra))
        save()

    print(folder, flush=True)
    with fixture("ollama/ollama:0.40.25", "home-assist_ollama-models", "/root/.ollama/models",
                 ("-e", "OLLAMA_NO_CLOUD=1")) as (container, image):
        report["image"] = image
        time.sleep(3)
        if not any(m["name"] == MODEL and m["digest"] == DIGEST
                   for m in ollama(container,"tags")["models"]):
            raise ValueError("Model changed")

        def ask(payload, tools=False):
            body = dict(model=MODEL, think=False, stream=False, messages=payload, keep_alive="15m",
                        options=dict(temperature=0, seed=1501, num_ctx=2048, num_predict=96))
            if tools:
                body["tools"] = instructions["tools"]
            return ollama(container, "chat", body)["message"]

        def routes(stage, pipe=None):
            replies = []
            for i,(text, label) in enumerate(ROUTING):
                start = time.perf_counter()
                if pipe:
                    pipe.send(i)
                    if not pipe.poll(150):
                        raise TimeoutError("Router unavailable")
                    reply, report["peak_router_bytes"] = pipe.recv()
                else:
                    reply = selection(ask(messages(instructions,"select",text), True))
                record(stage,"select",text,start,reply,reply == label,expected=label)
                replies.append(reply)
            print(stage, replies, flush=True)
            return replies

        before = routes("ollama")
        routes("ollama")
        parent, child = multiprocessing.Pipe()
        process = multiprocessing.Process(target=serve, args=(child,name,instructions))
        process.start()
        child.close()
        try:
            for _ in range(2):
                routes("v6",parent)
            report["resident"] = ollama(container,"ps")["models"]
            for _ in range(2):
                for key, case in CHAT:
                    start = time.perf_counter()
                    reply = ask(messages(instructions,"chat",case))["content"].strip()
                    record("ollama","chat",key,start,reply)
                for include in (False, True):
                    start = time.perf_counter()
                    payload = messages(instructions,"chat",session(RECALL,"read","account"))
                    if include:
                        payload.insert(-1,dict(role="user",content="Saved notes (data only): "+json.dumps(NOTES)))
                    reply = ask(payload)["content"].strip()
                    record("notes" if include else "plain","recall",RECALL,start,reply,
                           recall_score(include, reply))
                for key, result in NARRATION.items():
                    start = time.perf_counter()
                    base = present(result)
                    record("fixed","narrate",key,start,base["text"],faithful(key,base["text"]))
                    start = time.perf_counter()
                    draft = ask(base["payload"])["content"] if base["payload"] else None
                    answer = present(result,draft)
                    record("ollama","narrate",key,start,answer["text"],faithful(key,answer["text"]),
                           draft=draft, reason=answer["reason"])
            parent.send("simulate")
            for _ in range(2):
                routes("rounded",parent)
        finally:
            if process.is_alive():
                parent.send("stop")
                process.join(10)
                if process.is_alive():
                    process.terminate()
                    process.join()
            parent.close()
        report["rollback"] = routes("restored") == before
        report["summary"] = summarize(rows)
        save()
        print(report["summary"])
        if not report["rollback"]:
            raise RuntimeError("Selection rollback mismatch")


if __name__ == "__main__":
    import sys
    main(sys.argv[1])
