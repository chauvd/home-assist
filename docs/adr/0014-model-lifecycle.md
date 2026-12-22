# ADR-0014: Separate model development from household operation

## Status

Accepted for planning on 2026-12-21. See the [roadmap](../development/ROADMAP.md) for implementation status.

## Context

The owner wants to customize speech, wake words and conversational models without disrupting household use.

## Decision

Run training and evaluation separately from serving. Version approved datasets, configurations, licenses, artifacts and metrics. Compare candidates to a baseline before explicit promotion and retain a rollback target.

## Alternatives Considered

Live adaptation from household traffic lacks sample review and makes regressions difficult to reproduce.

## Consequences

Start with a small wake word experiment. Evaluate speech and language adaptations against held-out examples before committing resources.

## Security and Operational Considerations

Keep training local, exclude withdrawn data from future runs and trace affected artifacts. Removing a sample does not remove its influence from trained weights. Use simulated tools and no household credentials in experiments.
