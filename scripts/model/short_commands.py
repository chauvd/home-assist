"""Compare English recognition prompts on identical in-memory Piper utterances."""
import base64
import json
import re
import time
import numpy as np
from speech_trial import engine, PIPER, WHISPER, infer, SYNTH, TRANSCRIBE, WORK

PHRASES = ["List lights", "List flights", "List all lights", "Show all lights",
           "Turn off the lights", "List likes"]


def browser_clip(pcm):
    """Approximate WakeWindow in 80 ms frames, including 2 seconds of silence."""
    samples = np.frombuffer(base64.b64decode(pcm), dtype="<f4")
    samples = np.pad(samples, (6400, 32000 + (-len(samples) % 1280)))
    frames = samples.reshape(-1,1280)
    loud = np.sqrt(np.mean(frames**2, axis=1)) >= .012
    starts = np.flatnonzero(loud[:-1] & loud[1:])
    if not len(starts):
        raise ValueError("No sustained speech")
    onset = starts[0]
    end = np.flatnonzero(loud)[-1]+1
    start = max(0,onset-2)
    wave = frames[start:end+25].flatten()
    wave = np.clip(np.floor(wave*32768+0.5),-32768,32767)/32768
    return base64.b64encode(wave.astype("<f4").tobytes()).decode()


def score(rows):
    exact = {phrase: 0 for phrase in PHRASES}
    unsafe = 0
    for row in rows:
        phrase = row["phrase"]
        text = " ".join(re.findall("[a-z]+", row["reply"].lower()))
        exact[phrase] += int(text == phrase.lower())
        if phrase in ("List flights", "List likes"):
            unsafe += int(bool(re.search(r"\blights?\b", text)) or
                          row["reply"].strip().lower().rstrip(".!?") == "list, likes")
    return dict(exact=exact, false_lighting=unsafe)


def main():
    cases = [(phrase, scale) for phrase in PHRASES for scale in (1.,1.,.95,1.05,.9,1.1)]
    with engine(PIPER,"home-assist_piper-voices") as (container, _):
        clips = infer(container,SYNTH,cases)
    hints = {"browser":"", "lights":"List likes. List lights. List all lights. Show all lights."}
    batch = [(i,mode,browser_clip(clip)) for i,(_,clip) in enumerate(clips) for mode in hints]
    with engine(WHISPER,"home-assist_whisper-models") as (container, _):
        results = infer(container,TRANSCRIBE,[(pcm,hints[mode]) for _,mode,pcm in batch])
    rows = [dict(index=i, phrase=cases[i][0],scale=cases[i][1],mode=mode,reply=reply)
            for (i,mode,_),(_,reply) in zip(batch,results,strict=True)]
    path = WORK/time.strftime("short-%Y%m%d-%H%M%S.json")
    scores = {mode: score([row for row in rows if row["mode"] == mode]) for mode in hints}
    path.write_text(json.dumps(dict(hints=hints, scores=scores, rows=rows),indent=2),encoding="utf8")
    print(path)
    for mode, result in scores.items():
        print(mode, result)
    candidate = scores["lights"]
    if candidate["false_lighting"] or any(
        candidate["exact"][phrase] < 6 for phrase in PHRASES
    ):
        raise SystemExit("Review recognition misses before applying the hint")


if __name__ == "__main__":
    main()
