# ADR-0001: Use one Nx workspace with pnpm and strict TypeScript

## Status

Accepted on 2026-12-20.

## Context

The API, browser client and their test suites evolve together. A contract change can affect both applications, and contributors need reproducible dependency resolution on Windows and Linux.

## Decision

Manage all four projects in one Nx workspace. Use the Node.js range and pnpm pin in [package.json](../../package.json), the development version in [.nvmrc](../../.nvmrc) and one committed pnpm lockfile. Keep Nx packages aligned and inherit strict mode from [tsconfig.base.json](../../tsconfig.base.json).

## Alternatives Considered

Separate repositories would allow independent toolchain upgrades but require coordinated contract releases. A package workspace alone would require separate tooling for project discovery and dependency checks.

## Consequences

One change can update both sides of a contract and run the affected checks. Toolchain upgrades also affect every project, so verify peer compatibility and run the [workspace checks](../development/README.md#validation) together.

## Security and Operational Considerations

Use frozen installs and strict peer validation. Review dependency lifecycle scripts before granting build permission in [pnpm-workspace.yaml](../../pnpm-workspace.yaml). A successful install still requires a separate vulnerability assessment.
