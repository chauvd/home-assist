"""Piper-only synthetic fixtures. PCM remains in memory for this process."""
import base64
import hashlib
import json
import re
import statistics
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from safetensors.torch import save_file, load_file

from base_model import ROOT, WORK
from isolated import docker, fixture

VOICE = "en_US-lessac-low"
PIPER = "home-assist-piper:2.5.7-cuda"
WHISPER = "home-assist-whisper:3.13.0-cuda"
HINT = "Home lighting. Jarvis, dimmer, porch, foyer, atrium, mezzanine, solarium."
UTTERANCES = [
    "List lights", "Show all lights", "Dim the porch light", "Is the foyer light on",
    "Check the atrium dimmer", "Turn off the mezzanine lamp", "How bright is the solarium",
    "Is the reading nook lit", "What can you do", "Where are my saved notes",
    "Turn it off", "Hey Jarvis", "Check the library brightness", "Switch on the pantry lamp",
]
TRAIN_NEG = ["Hello", "Good morning", "Hey James", "Hey Jordan", "Hey Charlie",
             "List lights", "Turn off the lights", "Jarvis", "Hey", "Play music",
             "What time is it", "Dim the lamp", "Can you help me", "Hey Jackson"]
TEST_NEG = ["Hey Travis", "Hey Marcus", "Hey service", "Hey Jasper", "Hello Jarvis",
            "Hey Charles", "Check the garden", "Turn the porch light off", "Show my lights",
            "How bright is it", "Hey Alice", "Save a note", "Is the lamp on", "Goodbye"]


def wake_inputs():
    for split, speeds, negatives in (
        ("train", [0.82, 1.0, 1.18], TRAIN_NEG),
        ("test", [0.91, 1.09], TEST_NEG),
    ):
        for speed in speeds:
            for text in ["Hey Jarvis", "Hey, Jarvis!", "Hey Jarvis?", *negatives]:
                yield split, text, speed, text.startswith(("Hey Jarvis", "Hey, Jarvis"))


SYNTH = """
import json, time, sys, base64, numpy as np
from piper_tts import PiperVoice, SynthesisConfig
voice = PiperVoice.load('/data/en_US-lessac-low.onnx', use_cuda=True)
if 'CUDAExecutionProvider' not in voice.session.get_providers():
    raise RuntimeError('Piper CUDA unavailable')
for text, scale in json.load(sys.stdin):
    start = time.perf_counter()
    chunks = list(voice.synthesize(text, SynthesisConfig(length_scale=scale)))
    ms = round(1000 * (time.perf_counter()-start), 2)
    pcm = np.concatenate([chunk.audio_float_array for chunk in chunks])
    rate = chunks[0].sample_rate
    pcm = np.interp(np.arange(0,len(pcm),rate/16000),np.arange(len(pcm)),pcm)
    print(json.dumps([ms,base64.b64encode(pcm.astype('<f4').tobytes()).decode()]))
"""

TRANSCRIBE = """
import json, time, sys, base64, numpy as np
from faster_whisper import WhisperModel
model = WhisperModel('/data/models--Systran--faster-whisper-medium.en/snapshots/a29b04bd15381511a9af671baec01072039215e3',
                     device='cuda', compute_type='float16', local_files_only=True)
for pcm, hint in json.load(sys.stdin):
    audio = np.frombuffer(base64.b64decode(pcm), dtype='<f4')
    start = time.perf_counter()
    segments, _ = model.transcribe(audio, language='en', beam_size=5, temperature=0,
                                   initial_prompt=hint or None, condition_on_previous_text=False)
    result = ' '.join(s.text for s in segments).strip()
    print(json.dumps([round(1000*(time.perf_counter()-start),2),result]))
"""


def infer(container, source, batch):
    raw = docker("exec", "-i", container, "/usr/src/.venv/bin/python", "-c", source,
                 data=json.dumps(batch).encode(), timeout=300)
    rows = [json.loads(line) for line in raw.splitlines()]
    if len(rows) != len(batch):
        raise ValueError("Incomplete inference batch")
    return rows


def engine(image, volume):
    return fixture(image, volume, "/data", ("--entrypoint", "/bin/sleep"), ("infinity",))


def errors(expected, actual):
    words = lambda value: re.findall("[a-z0-9]+", value.lower())
    a, b = words(expected), words(actual)
    costs = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        new = [i]
        for j, y in enumerate(b, 1):
            new.append(min(costs[j] + 1, new[-1] + 1, costs[j-1] + (x != y)))
        costs = new
    return costs[-1], len(a)


def measure(run):
    wake = list(wake_inputs())
    phrases = [(text, scale) for scale in (1.0, 1.14) for text in UTTERANCES]
    with engine(PIPER, "home-assist_piper-voices") as (piper, piper_id):
        audio = infer(piper, SYNTH, phrases + [(text, scale) for _, text, scale, _ in wake])
    samples = [(pcm, hint) for _, pcm in audio[:len(phrases)] for hint in ("", HINT)]
    with engine(WHISPER, "home-assist_whisper-models") as (whisper, whisper_id):
        results = infer(whisper, TRANSCRIBE, samples)
    rows = []
    for i, (ms, transcript) in enumerate(results):
        text, scale = phrases[i//2]
        synthesis, pcm = audio[i//2]
        edits, count = errors(text, transcript)
        rows.append(dict(reference=text, scale=scale, prompted=bool(i % 2), piper_ms=synthesis,
                         duration_ms=round(len(base64.b64decode(pcm))/64), whisper_ms=ms,
                         transcript=transcript, edits=edits, words=count))
    report = dict(piper=piper_id, whisper=whisper_id, voice=VOICE, hint=HINT, rows=rows)
    (run / "speech.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    for scale in (1.0, 1.14):
        for prompted in (False, True):
            group = [r for r in rows if r["scale"] == scale and r["prompted"] == prompted]
            wer = sum(r["edits"] for r in group)/sum(r["words"] for r in group)
            print(scale, prompted, "WER", round(wer, 4),
                  {key: statistics.median(r[key] for r in group)
                   for key in ("piper_ms", "whisper_ms", "duration_ms")}, flush=True)
    return [(split, positive, np.frombuffer(base64.b64decode(pcm), dtype="<f4"))
            for (split, _, _, positive), (_, pcm) in zip(wake, audio[len(phrases):], strict=True)]

def train(run, samples):
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1
    hashes = {}

    def session(name):
        path = ROOT / "apps/assistant-web/public/wake" / (name + ".onnx")
        hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
        model = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
        return lambda x: model.run(None, {model.get_inputs()[0].name: x})[0].flatten()

    mel, embed, detect = map(session, ["melspectrogram", "embedding_model", "hey_jarvis_v0.1"])
    train_x, train_y, test = [], [], []
    for split, positive, pcm in samples:
        signal = np.pad(np.round(pcm.clip(-1, 1)*32767), (480+4800, 11200))
        bands = np.ones((76, 32), np.float32)
        window = np.zeros((16, 96), np.float32)
        frames, scores = [], []
        for i in range(0, len(signal)-1759, 1280):
            bands = np.roll(bands, -8, axis=0)
            bands[-8:] = mel(signal[None, i:i+1760]).reshape(8,32)/10+2
            window = np.roll(window, -1, axis=0)
            window[-1] = embed(bands[None, :, :, None])
            if i < 5120:
                continue
            if split == "test":
                frames.append(window.flatten())
                scores.append(float(detect(window[None])[0]))
            elif not positive or 0 <= i+1280-4800-len(pcm) < 5120:
                train_x.append(window.flatten())
                train_y.append(float(positive))
        if split == "test":
            test.append((positive, torch.tensor(np.stack(frames)), max(scores)))

    torch.manual_seed(1501)
    torch.set_num_threads(1)
    x, y = torch.tensor(np.stack(train_x)), torch.tensor(train_y)
    head = torch.nn.Linear(x.shape[1], 1)
    optimizer = torch.optim.AdamW(head.parameters(), lr=0.002)
    loss = torch.nn.BCEWithLogitsLoss(pos_weight=(1-y).sum()/y.sum())
    for _ in range(120):
        optimizer.zero_grad()
        loss(head(x).flatten(), y).backward()
        optimizer.step()
    path = run / "wake.safetensors"
    save_file(head.state_dict(), str(path))
    restored = torch.nn.Linear(x.shape[1], 1)
    restored.load_state_dict(load_file(str(path)))
    rows = []
    with torch.no_grad():
        for positive, frames, baseline in test:
            scores = restored(frames)
            torch.testing.assert_close(head(frames), scores)
            rows.append(dict(positive=positive, baseline=baseline, custom=float(scores.sigmoid().max())))
    for name, threshold in (("baseline", .97), ("custom", .5)):
        print(name, "hits, false alarms", [sum(r[name]>=threshold and r["positive"] == label
                                               for r in rows) for label in (True, False)])
    report = dict(models=hashes, head=hashlib.sha256(path.read_bytes()).hexdigest(),
                  phrase="Hey Jarvis", seed=1501, torch=torch.__version__, ort=ort.__version__,
                  inputs=list(wake_inputs()), results=rows)
    (run / "wake.json").write_text(json.dumps(report, indent=2), encoding="utf8")


if __name__ == "__main__":
    directory = WORK / time.strftime("speech-%Y%m%d-%H%M%S")
    directory.mkdir()
    print(directory, flush=True)
    train(directory, measure(directory))
