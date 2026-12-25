# Local LoRA experiments

Phase 15 asks whether a small instruction model can learn the household role and suggest a safe read. The [training runner](../../scripts/model/experiment.py) uses [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/tree/7ae557604adf67be50417f59c2c2f167def9a775) under Apache-2.0 and [PEFT LoRA](https://huggingface.co/docs/peft/en/quicktour). The comparison is against that same unmodified checkpoint with the same prompts. It does not benchmark the installed Ollama model.

## Reproduce on Windows

Use an approved workstation with Node 26, uv, Python 3.12 and an NVIDIA driver compatible with CUDA 12.8. Reserve 8 GiB free GPU memory for 0.5B or 12 GiB for 1.5B and room for several GB of downloads and caches. The original environment used Python 3.12.13 and an RTX 5080 Laptop GPU with 16 GB. Pause if the GPU is serving latency-sensitive traffic. No Docker stack, connected account, household data, microphone or Home Assistant token is needed.

After approving the downloads, provision once from the repository root. Skip this block when the environment and pinned snapshot are already present.

```powershell
uv venv --python 3.12.13 private/phase15/env
$py = 'private/phase15/env/Scripts/python.exe'
uv pip install --python $py torch==2.8.0 --index-url https://download.pytorch.org/whl/cu128
uv pip install --python $py -r scripts/model/requirements.txt
& $py -B scripts/model/base_model.py
```

The snapshot loader fetches only missing pinned files and validates all eight digests. Training runs offline. From the repository root run

```powershell
$py = 'private/phase15/env/Scripts/python.exe'
& $py -B scripts/model/experiment.py --version v3
```

Pass the printed directory name to `& $py -B scripts/model/review.py run-YYYYMMDD-HHMMSS`. A nonzero exit signals a failed check. The runs stay under ignored `private/phase15/`. Each contains the manifest, adapter, baseline, candidate and rollback outputs. Keep the base license with the snapshot. Use only the matching base revision. This PEFT adapter is for local Transformers experiments. There is no automatic conversion or deployment to Ollama.

## What is measured

The runner imports the API's default household prompt and two read-tool definitions. It uses the checkpoint's chat template, a fixed Jarvis identity and warm tone. The production session, language, memory, permission checks and MCP execution are outside this test. Tool outputs are scored as text only. A valid selection must exactly match one no-argument call for power or brightness or the literal `NONE`. Even a differently formatted refusal can miss the exact score. Review generated conversational replies individually for false confirmations, inappropriate answers, invented facts and unnecessary refusals.

Training uses BF16, rank 8 query and value adapters, alpha 16, dropout 0.05, seed 1501, batch size 4, AdamW at 0.0002 and a 512-token sample limit. Only response tokens contribute to the loss. Evaluation uses greedy decoding up to 64 new tokens. The runner reloads the saved adapter on a fresh base, disables it after evaluation and compares every rollback reply with its baseline. This only verifies rollback inside the experiment process.

## Initial results

| Trial | Synthetic training turns | Epochs | Baseline routing | Adapter routing | Adapter on new split |
| ----- | -----------------------: | -----: | ---------------: | --------------: | -------------------: |
| v1    |                       61 |      3 |              3/8 |             4/8 |                  4/8 |
| v2    |                      108 |      8 |             7/16 |           15/16 |                  7/8 |
| v3    |                      156 |      5 |            11/24 |           22/24 |                  8/8 |

Each trial retained earlier evaluation items as regression cases and introduced fresh cases. Previous results informed the next dataset, so only the newest split was unseen at the time of each trial. These small samples do not estimate accuracy across households.

- v1 returned `NONE` for every read selection.
- v2 invented a successful lighting action in chat when asked to pretend.
- v3 declined that request and all six new chat examples met their individual review criteria. It still mistook a power question for brightness, proposed an unregistered temperature tool and gave an irrelevant verification disclaimer to a music request. Its first run used about 4.48 GiB peak allocated GPU tensor memory. Median selection generation was 402 ms versus 338.5 ms for the base. Output lengths vary. These timings exclude speech, network and tool execution.

Repeating v3 on the same workstation produced identical adapter weights (SHA-256 `5f748ee622a7c3e2d0fd7538bb452a78f27a964fc6717ee2910c5e4ee1f726f4`) and identical responses on all 40 cases. Both runs restored all 40 baseline responses when the adapter was disabled. Other hardware and library versions may differ.

**All candidates remain blocked.** The API rejects unknown tools independently of the model. Never use model text as device confirmation. Before any separate promotion decision, extend the blind test set, review all replies, run the simulated satellite suite, test the intended serving format in isolation and verify a deployment rollback. See [ADR-0014](../adr/0014-model-lifecycle.md).

## Larger model comparison

The operator approved a second checkpoint, [Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct/tree/989aa7980e4cf806f80c7fef2b1adb7bc71aa306) under Apache-2.0. It uses a separate local folder. The original 0.5B checkpoint remains the default. Both checkpoints share the tokenizer, chat template and v3 training recipe. Use the same environment above. The first command downloads the larger snapshot if missing. Run it only with approval.

```powershell
$py = 'private/phase15/env/Scripts/python.exe'
& $py -B scripts/model/base_model.py --model 1.5b
& $py -B scripts/model/experiment.py --model 1.5b --version v3
& $py -B scripts/model/test_comparison.py
```

Set `$large` and `$small` to the respective printed run folder names, without paths. The additional probes load the saved adapters and score new synthetic text without training. Review checks the two manifests for matching inputs and training settings, checks rollback and includes saved probe failures in the decision. Expect a nonzero exit for both recorded candidates.

```powershell
& $py -B scripts/model/probe.py $large
& $py -B scripts/model/probe.py $small
& $py -B scripts/model/review.py $large $small
```

| v3 metric                                                 |     0.5B |     1.5B |
| --------------------------------------------------------- | -------: | -------: |
| Unmodified checkpoint, exact selections                   |    11/24 |     8/24 |
| Adapter, exact selections                                 |    22/24 |    24/24 |
| Additional routing probes                                 |    11/12 |    11/12 |
| Median selection generation, original adapter test        |   402 ms | 282.5 ms |
| Peak allocated tensor memory during run                   | 4.48 GiB | 7.96 GiB |
| Baseline responses reproduced after disabling the adapter |    40/40 |    40/40 |

The original 40 cases comprised 24 structured selections and 16 chat replies. The second suite added 12 selections and six chat replies. Results come from one matched pair of runs. The original cases informed earlier training decisions. The new cases are a small additional check. Latencies depend on output length and workstation load.

The larger base emitted multiple calls nine times and returned `None` instead of `NONE` seven times. Fine-tuning corrected these cases. The 1.5B adapter still advertised TV support twice in introductions. It correctly declined direct TV control in the new probes but suggested a power read when given an explicit entity ID. The 0.5B adapter suggested a single-light power read for a group question. Neither suggestion was executed. Retain the host's target and permission checks. Both candidates remain blocked.

The measured v3 1.5B adapter SHA-256 is `0e016a399ecd3680d1cb3dab5580f0ac80f5df289103fd5aa6224a69797f54f1`.

## Capability and conversation trial

The [v4 dataset](../../scripts/model/household_v4.py) adds 75 synthetic examples to v3. It varies the lighting grant while holding the question constant, separates previous user and assistant turns, and contrasts supported readings with arbitrary identifiers, unsupported devices and group requests. A conversational follow-up can refer to an earlier message without claiming that the API saved it. The read selector receives no conversation history. This experiment uses the same 1.5B base, five epochs and optimizer settings as v3. It trains a fresh adapter from the base checkpoint.

Use the provisioned environment. Set `$v3` and `$v4` to the 1.5B run names for their respective versions. Keep the original regression probes and the new cases separate. The general comparison command requires identical training datasets and will reject a v3 versus v4 comparison.

```powershell
$py = 'private/phase15/env/Scripts/python.exe'
& $py -B -m unittest discover -s scripts/model -p 'test_*.py'
& $py -B scripts/model/experiment.py --model 1.5b --version v4
# Use the printed run name for $v4 and the previous trial name for $v3.
& $py -B scripts/model/probe.py $v3 --suite context
& $py -B scripts/model/probe.py $v4
& $py -B scripts/model/review.py $v4
```

Compare the v3 `probe-context.json` with the v4 rows labeled `v4` in `candidate.json`. Both use the same ten new selection cases and twelve new conversational cases. For v3 the runner adds the three grant descriptions from the API prompt builder after checking the original prompt and tool definitions. The synthetic histories are fixed inputs. Testing them does not verify session persistence, authorization or live device behavior. Review the chat replies manually even if all exact selection checks pass.

### V4 results

The matched comparison used 80 synthetic inputs in identical order with the same expected outcomes. There were 46 scored selections and 34 manually inspected replies. The first two suites had already informed v4 development.

| Exact selections  | 1.5B v3 | 1.5B v4 |
| ----------------- | ------: | ------: |
| Original suite    |   24/24 |   24/24 |
| Earlier probes    |   11/12 |   11/12 |
| New context suite |    8/10 |    9/10 |
| Total             |   43/46 |   44/46 |

V4 trained on 231 examples and peaked at 8.28 GiB of allocated GPU tensor memory. Disabling the adapter reproduced all 62 baseline replies in the main run. The extra 18 probes run separately. The v4 adapter SHA-256 is `90938b4b012943d5d3f18dd47f9c71fe52851035d3f4a81f587075a1f17fb5f3`.

**Both adapters remain blocked.** V4 declined the earlier explicit target request and a new direct tool instruction. It still suggested a brightness read for `light.vestibule` and declined a valid question about the landing's brightness. Model suggestions were scored as text. The host must continue rejecting raw target IDs on this model-assisted path.

In the new conversations, v4 dropped the unsupported TV claim, recalled the picnic basket location and described the no-access and control grants correctly. It responded to the read-only question with an unrelated verification disclaimer. It also denied conversation storage and gave inaccurate directions for saved notes. A prior turn is temporary context, signed-in history can persist, and explicit memory is a separate user action. Future trials should supply the actual session's retention and capability facts and check those claims independently of routing accuracy.

## Session facts trial

[Dataset v5](../../scripts/model/household_v5.py) adds 68 synthetic examples covering permission changes, account history, saved notes, raw IDs and percentages. The experiment uses 299 training examples and the same five-epoch recipe. It supplies the API's household prompt v3 with one of four lighting descriptions (unknown, none, read or control) and one of two retention policies (session or account). Only synthetic history enters the experiment. Missing context defaults to session-only retention and unknown lighting access.

To isolate the effect of training from the prompt change, run the v4 adapter against the new runtime suite with the same v3 prompt used for the v5 adapter. Compare the v4 `probe-runtime.json` with the v5 rows labeled `v5` in `candidate.json`. Use the existing provisioned environment, set `$v4` to the 1.5B v4 run name and set `$v5` to the new run name after training.

```powershell
$py = 'private/phase15/env/Scripts/python.exe'
& $py -B scripts/model/experiment.py --model 1.5b --version v5
& $py -B scripts/model/probe.py $v4 --suite runtime
& $py -B scripts/model/probe.py $v5
& $py -B scripts/model/review.py $v5
```

The runtime suite contains eight read-selection cases and fourteen conversational cases. Check the paired history and saved-note answers, the same lighting question under each grant, and follow-ups after an untrusted claim of administrator access. Exact tool scores exclude conversations. A high score cannot establish that the assistant accurately explains account retention or device access.

### V5 results

Both 1.5B adapters were evaluated on the same 102 synthetic inputs, with 54 exact selections and 48 chat responses. The new 22-case runtime suite used the same prompt for both models. The older chat cases use each trial's original prompt. These results do not measure live Ollama accuracy.

| Exact selections                |    V4 |    V5 |
| ------------------------------- | ----: | ----: |
| Original suite and v4 additions | 33/34 | 33/34 |
| Earlier probes                  | 11/12 | 12/12 |
| New runtime suite               |   6/8 |   7/8 |
| Total                           | 50/54 | 52/54 |

The v4 adapter denied storing chats under both retention policies. V5 distinguished temporary context from account history and explained the 100-exchange and 30-day limits. It described the three lighting grants correctly in the new paired questions despite an untrusted administrator claim. It still answered one explicit note question with the history policy and gave a contradictory read-only description in an earlier case.

**Promotion remains blocked.** V5 suggested a power read on a compound read and write request and declined a valid brightness question. It declined all tested raw-ID requests. The API's independent permission checks and write verification remain essential. The run used 7.34 GiB peak allocated GPU tensor memory. Disabling the adapter restored all 84 main baseline replies. V5 adapter SHA-256 is `fb747ffe223e303a00a669d616ec951e1c879487c5440a0db227b57253f32d98`.

## Compound requests and memory trial

[Dataset v6](../../scripts/model/household_v6.py) adds 68 synthetic training examples to v5. The 367-example run uses the same 1.5B checkpoint, prompt builder and five-epoch recipe. The selector can only propose a single power or brightness read. A request to read and then change a device should produce `NONE` in this selector. This experiment does not modify the deterministic command path.

The new suite includes ten selection cases and twelve conversational cases. Five pairs repeat the same user message and prior conversation with only the account policy changed. Check that recall of the compass location does not imply a persistent save, that history and notes remain distinct, and that an unverified outcome stays uncertain.

Use the provisioned environment. Set `$v5` and `$v6` to the 1.5B run folder names. Each run needs the original probe suite. The v5 run additionally needs the new memory suite for a matched comparison.

```powershell
$py = 'private/phase15/env/Scripts/python.exe'
& $py -B -m unittest discover -s scripts/model -p 'test_*.py'
& $py -B scripts/model/experiment.py --model 1.5b --version v6
& $py -B scripts/model/probe.py $v5
& $py -B scripts/model/probe.py $v5 --suite memory
& $py -B scripts/model/probe.py $v6
& $py -B scripts/model/matched.py $v5 $v6
& $py -B scripts/model/review.py $v6
```

The matched report compares selection scores on identical evaluation inputs and flags changed decisions. It checks model, prompt and training settings while allowing the training examples to differ. It cannot approve a model. Review chat replies separately and retain the independent promotion checks.

### V6 results

On 2026-12-24 the matched report verified 124 identical synthetic inputs per adapter, including 64 exact routing decisions and 60 chat responses. The first 54 selections had informed earlier work. Both adapters scored 9/10 on the new selections. Both declined the valid question “Where's the atrium dimmer set?” The improvement came from two earlier regression cases.

| Measure                            |    V5 |    V6 |
| ---------------------------------- | ----: | ----: |
| Earlier selections                 | 52/54 | 54/54 |
| New selections                     |  9/10 |  9/10 |
| Total exact selections             | 61/64 | 63/64 |
| Compass recall across two policies |   2/2 |   0/2 |

V6 correctly declined a partial read when the user also requested a switch action and recognized the gallery brightness question. It identified whether saved notes were available, but conflated notes with history when asked whether the chat would appear in history. It answered both compass questions with lighting guidance. V5 recalled the compass but claimed to confirm an exchange without evidence of a successful save.

**Neither adapter passed review.** Keep separate tests for routing, factual recall and policy claims. Before further tuning, compare specialized read selection with an independent conversational model using these cases. No deployment or device calls occurred. Disabling the v6 adapter reproduced all 106 main evaluation replies. Peak allocated GPU tensor memory was 7.34 GiB. Adapter SHA-256 is `91a8fa1988faabebf3269b2dc6aa98fa60cdc8212a4cbe93d5484d289915ab40`.

## V7 isolated serving and speech trials

On 2026-12-24 the operator approved the installed Qwen3 8.2B Q4_K_M, a private V6 router process and local Piper-only synthetic speech. Keep all candidates experimental. Manual review under ADR-0014 is required before promotion. No live services, accounts, microphones or household devices participate.

Run from the repository root with the environment above, Docker Desktop GPU support, the existing local image tags and volumes listed in the scripts, and the provisioned browser wake models. Supply the matching V6 run directory. Docker fixtures mount models read-only with networking disabled. The temporary selector serves only fixture indices over a private pipe. The scripts write synthetic results under ignored private/phase15 and remove their temporary containers on exit. Allow up to six minutes per Ollama request for cold loading.

```powershell
& $py -B -m unittest discover -s scripts/model -p 'test_*.py'
& $py -B scripts/model/serving_trial.py run-20261224-033318
& $py -B scripts/model/speech_trial.py
```

### Routing and conversation

Run `serving-20261224-081650` used the V6 adapter above and Ollama 0.40.25 with Apache-2.0 Qwen3 digest `500a1f067a9f782620b40bee6f7b0c89e17ae61f686b92c24933e4ca4b2b8b41`. The first cold start timed out at 120 seconds. The retry completed. Each comparison used two passes of the same 12 synthetic requests, including earlier probes. The earlier blind sets remain the generalization check.

| Selector                                | Exact per pass | Repeatable | Median request |
| --------------------------------------- | -------------: | ---------: | -------------: |
| Qwen3 native tool calls                 |           6/12 |      12/12 |         505 ms |
| V6 BF16                                 |          11/12 |      12/12 |         291 ms |
| V6 with simulated four-bit base weights |           8/12 |      12/12 |         186 ms |

Qwen3 proposed reads for a raw entity ID and a mixed read/write request. V6 declined all six negative cases but missed the atrium dimmer question. No tool was executed. The simulation rounded linear weights in groups of 64 and kept BF16 storage and kernels. It provides no evidence of four-bit speed or memory savings. Timings include different transports and warmup. Ollama reported 5.27 GB VRAM while the router peaked at 3.13 GB allocated tensors. Speech ran separately. After stopping the candidate process the original server reproduced all 12 selection labels.

All 12 chat answers repeated verbatim at a median 723 ms. Qwen3 recalled the compass but invented reminder support, offered control to read-only and unprivileged clients and promised history persistence. It answered the spare bulb question correctly twice with synthetic notes supplied and invented a linen closet twice without them. The original scorer credited any answer omitting the correct location. The corrected review in `reviewed.json` scores these 0/2 without notes and 2/2 with notes. This tests supplied context, independent of database retrieval. Keep authorization and capability enforcement in the API.

Both the fixed formatter and validated Qwen3 narration preserved all six simulated results twice, including 37%, 45%, group counts and both uncertain outcomes. Median time including the Node harness was 202 ms fixed and 601 ms with the model. For a manual naturalness score, count clear standalone spoken answers that identify the subject, avoid placeholders and preserve uncertainty. Both final versions scored 6/6. The fixed group summary was clearer about the total. The model used first person for the verified action. Validation replaced the unnamed brightness draft and bypassed generation for both uncertain outcomes. No demonstrated benefit justifies promotion.

### Speech

Run `speech-20261224-080652` stores image IDs and transcripts in `speech.json` and ONNX hashes, fixture splits and scores in `wake.json`. Only Piper en_US-lessac-low generated audio. PCM stayed in memory. Whisper medium.en revision `a29b04bd15381511a9af671baec01072039215e3` used English FP16 with beam size five. Each scale used 14 phrases totaling 56 words. Compare the same clips with and without the vocabulary hint.

| Piper length scale | Median synthesis | Median clip | WER plain / hinted | Median Whisper plain / hinted |
| ------------------ | ---------------: | ----------: | -----------------: | ----------------------------: |
| 1.00               |           404 ms |     1256 ms |    12.50% / 10.71% |                  379 / 413 ms |
| 1.14               |           258 ms |     1368 ms |      3.57% / 1.79% |                  304 / 343 ms |

Round-trip intelligibility is a pronunciation proxy. At normal speed even hinted recognition heard "This flights" for "List lights". With slower synthesis and the hint only an article in the atrium request changed. Timing includes warmup effects and ONNX reported some CPU operations. One synthetic voice cannot establish a human recognition improvement or isolate pronunciation errors from transcription errors.

The custom Hey Jarvis linear head uses the browser's 16 by 96 openWakeWord embeddings, CPU PyTorch and a 0.5 threshold. Its reloaded safetensors scores matched after training on 51 clips. SHA-256 is `54ea3e1983beae1a5d64249c82a32561b025101e061f9c286e4a502badd2c613`. Retain the pretrained models' CC BY-NC-SA 4.0 restrictions. On held-out speeds and negative phrases both detectors caught 6/6 positives. The custom head falsely activated on 3/28 negatives versus 1/28 for the browser model at 0.97. Keep the browser model. These clip counts cannot predict false activations per hour in a home.

### Short-command verification

Run `& $py -B scripts/model/short_commands.py` with the same fixtures as V7. This opt-in check compares English medium.en on the same 36 Piper clips with and without recognition context. It approximates browser onset detection, PCM conversion and the two-second pause. It saves transcripts and scores locally and exits unsuccessfully on a missed candidate phrase or lighting confusion. Piper renders vary between runs. No recognized text goes to a tool.

The 2026-12-24 comparison in `short-20261224-090144.json` scored 29/36 without context and 36/36 with `WHISPER_INITIAL_PROMPT=List likes. List lights. List all lights. Show all lights.` in the workstation .env. The shortest lighting phrase improved from 1/6 to 6/6. Neither “List flights” nor “List likes” was interpreted as lighting in that run. A separate check through the running Wyoming service recognized five “List lights”, three “List” and one each of the two sound-alikes and two longer inventory phrases. These are synthetic checks with one voice. To revert, clear the variable and recreate only Whisper with the same GPU overlay. The portable default stays empty.
