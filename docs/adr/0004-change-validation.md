# ADR-0004: Validate changes locally and in CI

## Status

Accepted on 2026-12-20.

## Context

Developers need quick feedback on individual edits. A change to workspace configuration can affect every project, and local Git hooks can be bypassed.

## Decision

Use Husky to run lint-staged and commitlint on commits. Run affected Nx checks, direct API typechecks and isolated Vitest tests before pushing. Run full workspace checks and builds in GitHub Actions. See the [development guide](../development/README.md#commit-and-push-checks).

## Alternatives Considered

Full builds on each commit slow down small edits. CI alone delays feedback until a push.

## Consequences

Formatting applies incrementally to changed files. Hooks check the working tree at push time, so CI validates the submitted revision independently. Requiring successful checks before merge needs repository settings.

## Security and Operational Considerations

CI uses read-only repository permissions and a frozen lockfile. Keep household credentials and hardware out of these checks. Avoid unrestricted Nx test runs while API E2E teardown can kill unrelated processes.
