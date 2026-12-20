# ADR-0002: Separate the browser client from the trusted API

## Status

Accepted on 2026-12-20.

## Context

The browser needs interactive controls and access to user-selected media devices. Household credentials and privileged operations require a trusted execution environment.

## Decision

Use a React SPA with Vite and React Router for Assistant Web. Use NestJS for the Assistant API. Keep transport handlers thin and compose providers in the backend. Share browser-compatible contracts through public library entry points when needed.

## Alternatives Considered

A browser that calls infrastructure directly would expose privileged access to clients. Server-side rendering would add a rendering service without a requirement for server-rendered pages.

## Consequences

The [Nx dependency rules](../libs/README.md#dependency-rules) separate browser, server and shared projects. Both applications and their E2E suites are tagged. Future shared contracts must remain usable without Node.js dependencies.

## Security and Operational Considerations

ESLint checks imports at development time. The API must validate incoming data and authorize each privileged operation at runtime. Keep credentials out of browser storage. The generated applications do not yet implement privileged operations.
