# ADR-0014: Separate model development from household operation

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

The owner wants to customize speech, wake words and conversational models without disrupting household use.

## Decision

Run training and evaluation separately from serving. Version approved datasets, configurations, licenses, artifacts and metrics. Compare candidates to a baseline before explicit promotion and retain a rollback target.

## Alternatives Considered

Live adaptation from household traffic lacks sample review and makes regressions difficult to reproduce.

## Household assistant profile

On 2026-12-23 the operator limited the assistant to home controls, assistant help, greetings and saved household notes. Seed chat at request time with a versioned system prompt so purpose and capability changes can be evaluated without modifying model weights. Apply the same profile to browser and satellite chat. Keep name and tone reloadable. Keep tool permissions, wake detection and supported operations independent of the profile.

Route authorized commands before chat. Chat cannot dispatch actions. Household prompt v2 removes the English conversational allowlist. Use the model to handle paraphrases and decline off-topic chat. This is a behavioral goal and can fail. Pass a description of satellite lighting grants to the model when known. Keep the two structured read choices separate from chat. The host resolves the light, validates the call and rechecks authorization. Direct write commands remain deterministic under ADR-0019. The speech summary task has its own server instruction and no memory or tools.

The operator approved local LoRA experiments with synthetic text only. Run the [offline trials](../development/model-training.md) independently from Ollama, without loading household settings or credentials. Treat generated tool calls as text for scoring. A fabricated action or incorrect tool selection blocks promotion. Never deploy based solely on a higher aggregate score.

Account linking, playback and web search are unavailable. Any future integration needs a separate provider, explicit account consent and revocation, narrowly scoped registered tools, and tests for denied requests and outages before the assistant advertises it. Never put account credentials in the profile, prompts or notes.

### Session facts

Household prompt v3 supplies the lighting grant and retention policy for the current session. Derive lighting descriptions from configured providers, server flags and authenticated grants. A configured service does not imply a reachable device. Describe account retention only for an authenticated owner with persistence enabled. Storage can fail and history is separate from explicit memory. No prompt can prove that a specific save succeeded. Never accept these facts from the chat body or use generated text to authorize an action. Retain the earlier prompt for offline comparisons.

## Consequences

On 2026-12-23 the operator skipped the private recording and dataset management workflow for home use. Phase 15 starts with versioned synthetic conversations and simulated tools. Household consent does not itself start recording or import history, memory or troubleshooting data. Keep the recording defaults in ADR-0013. Use synthetic or independently approved inputs for subsequent speech and language experiments. Retain the evaluation, promotion and rollback requirements.

## Security and Operational Considerations

Keep training local, exclude withdrawn data from future runs and trace affected artifacts. Removing a sample does not remove its influence from trained weights. Use simulated tools and no household credentials in experiments.

### Conversation feedback (2026-12-24)

[Saved voice requests and ratings](0020-assistant-persistence.md) remain outside the training pipeline. A negative reaction can indicate a transcription, intent, execution or wording problem. It does not provide a corrected label. Require a separately approved review and export workflow before adapting models with household data. Keep synthetic evaluations independent.
