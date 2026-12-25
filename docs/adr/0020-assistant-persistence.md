# ADR-0020: Isolate assistant persistence in PostgreSQL

## Status

Accepted and implemented on 2026-12-23 for preferences, authenticated chat history and explicitly saved memories. The operator approved local activation and default retention without a UI toggle.

## Context

Preferences must survive API restarts and stay private to each signed-in Home Assistant user. The assistant already works without a database. The operator approved a separate local database, explicit migrations and isolated integration tests.

## Decision

Use [PostgreSQL](../deployment/README.md#assistant-database) with a private network and a named volume. On 2026-12-23 the operator consolidated PostgreSQL into the root `home-assist` Compose project for unified startup, shutdown and Docker Desktop grouping. A profile keeps storage optional for standalone clients. The persistence overlay activates it for authenticated deployments. Retain migrated data volumes as external resources. Keep explicit migrations and independent service maintenance. Use the pg driver with parameterized SQL behind typed repository interfaces. The first repository stores an optional light-list order per user. A missing preference means use the existing alphabetical order. The browser can review, change and reset this order.

Apply numbered SQL files explicitly in transactions under a migration lock. Record filenames and SHA-256 checksums. Never edit an applied migration. Append the next version. Review schema changes and back up before applying them.

The API derives the owner from a revalidated Home Assistant session. Never accept a request-supplied owner. Scope every query to that owner and set transaction-local identity on the same connection for row-level security. The runtime role cannot administer the database. Row policies protect against query mistakes. They cannot authenticate the caller or protect against a compromised runtime credential.

## Alternatives Considered

An ORM adds code generation and schema lifecycle tools before there is a need for them. Per-user files complicate concurrent changes, deletion and recovery across satellites.

## Consequences

Keep ephemeral conversation state independent of database availability. Use alphabetical sorting and omit recalled notes during a storage outage. History is best effort and the API does not queue failed writes for replay. Never report a failed save as successful or use defaults to grant household access. Home Assistant owns entity state, devices and areas. Existing satellite assignments remain operator-managed files.

## Security and Operational Considerations

- Store only a validated 32-character user ID and sort choice until reset. Clearing a preference deletes its row. Older backups may retain it until they expire.
- The operator enabled history and memory by default for authenticated users on storage-connected deployments. Keep up to 100 completed exchanges per Home Assistant account for 30 days. Store up to 20 explicitly saved memories of 256 characters each for 90 days. Filter expired entries on read and purge at API startup and hourly. User deletion and review are independent for the two collections. No enable or disable UI is provided. This decision updates the text retention default in [ADR-0013](0013-audio-privacy.md). Audio, troubleshooting and training remain separate.
- Memory consists of notes explicitly added in Settings. To correct a note, forget it and save its replacement. Pass only those notes to tool-free chat. Saved history is for review only. Treat recalled text as untrusted context. Never infer permission, device state or authorization from memory.
- Keep administrative and application secrets separate. Do not store household credentials, audio or raw provider payloads in ordinary records, logs or migration history. Future troubleshooting records must be sanitized before persistence.

## Activity and troubleshooting amendment

On 2026-12-23 the operator approved retaining the existing satellite assignment file and deployment lighting permissions. Recreate the API to reload configuration. Recheck assignments and Home Assistant authorization on requests. Database restoration cannot grant control.

Migration 0004 adds owner-scoped events. Authenticated satellite turns and direct chat requests retain operation, outcome and duration with a server-generated request ID for 30 days. These best-effort, user-deletable activity records cannot serve as a tamper-proof security log. Internal speech summaries are excluded.

A separate seven-day opt-in permits light troubleshooting across the account. Link the sanitized pre-phrasing result, final reply, speech text, verification, fallback, configured model tag and prompt revision to the audit by request ID. The tag may point to a different model after an update. Speech text does not prove playback. Skip suspect or oversized content. Keep each trace for at most seven days. Withdrawal deletes traces and consent together. Never use events for memory, training or device authorization. Backup copies age out separately.

## Backup and maintenance amendment

On 2026-12-23 the operator approved and activated [daily backups](../deployment/README.md#scheduled-backups), tuned autovacuum and [table budgets](../infrastructure/README.md#database-maintenance-and-capacity). Run a non-root backup worker in the application project using the pinned database image. Mount only its dedicated credential and restrict networking to storage. The worker needs cross-user reads for complete dumps. Its login bypasses row policies and has explicit SELECT grants on the four current tables. It has no application write grants. Every new migration adding stored data must review backup permissions, size limits and restore tests.

The quota trigger serializes checks per table under read committed isolation and denies excess writes. Data expiry and operator deletion remain independent. Rotating automatic backups retain seven successful days. Keep manual snapshots separate. Artifacts must remain local and operator-protected.

### Conversation history and feedback (2026-12-24)

Migration 0005 extends each history row with an independent conversation UUID, transcript, optional original request audio, latest spoken reaction and nullable rating. The exchange UUID identifies a single completed reply. New chat rotates the conversation UUID independently of authentication, replay protection and light references. IDs never grant access. Old records remain separate. Only the revalidated owner may attach one WAV within two minutes of creating a voice record, play it on demand or change a rating. A failed upload leaves text intact. Audio and transcript count against the existing 64 MiB payload and 128 MiB relation thresholds. Quota exhaustion can prevent saves before the per-user limit. Feedback never extends expiry.

Keep up to 100 completed exchanges per account for 30 days. Removing an exchange also removes its audio and rating. Existing local unencrypted PostgreSQL archives include these records until rotation or manual removal. Reapply deletions after restore. No training use is authorized by retention or feedback.
