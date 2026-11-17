# Controlled restore drill — 17 November 2026

Operator: Codex with the project owner. Scope: OPS-03 and controlled OPS-06
evidence. No live traffic was switched. No message was sent. All deliberate
fixture identities used reserved `example.invalid` addresses.

| Evidence | Observed result |
| --- | --- |
| Source / target | `sbbkhwkbhnylhnpsriru` / `rfryfvfotojnjhtxriep`; distinct hosted Free projects, PostgreSQL 17.12 |
| Clean target | Zero Auth users, no application schema/migration history/roles before restore; TLS-verified session pooler |
| Stored backup | [Manual run 44101609406](https://github.com/Shown246/QuizForge/actions/runs/44101609406), artifact 14335513362; private download/digest/decryption verified |
| Snapshot cutoff | 2026-11-17 14:18:46.470 UTC |
| Encrypted size / retention | 63,848 bytes; seven-day artifact retention verified by the workflow |
| Format / tools | `quizforge-logical-v1`; pg 8.23.1, age 1.3.2, Node 24.18.0; 39 exact archived migrations |
| Deliberate workload | Three owners, four quizzes, five immutable versions, five completed attempts; one 2/3 result pinned before a changed key/title and a later 3/3 result |
| Newer independent deletions | One quiz and one account, accepted after the snapshot; actual source worker purges completed only after verified journal storage |
| Account journal artifact | 14336782204; authenticated expiry 2026-12-01 14:21:03.692 UTC |
| Quiz journal artifact | 14335753497; authenticated expiry 2026-12-01 14:21:22.199 UTC |
| Controlled replay cutoff | 2026-11-17 14:21:57.337 UTC; both known fixture deletions independently reverified before restore |
| Successful restore/Auth stage | 35.681 seconds, excluding setup, failed attempt, browser build and operator time; this is not a production recovery-time estimate |
| Application verification | Fresh production build against target; two Playwright checks pass, Desktop Chrome and Pixel 7; server bound only to 127.0.0.1 and stopped afterward |
| Secret audit | All 27 restored browser assets pass the expanded source/target/fixture credential scan |

The loader restored original Auth IDs/identities and account timestamps, matching
application columns, roles, grants, RLS, functions and triggers. Historical review
DTOs matched the source exactly, including question/key/title snapshots and stored
scores. Progress matched exact post-deletion aggregates for two retained owners.
Cross-owner result reads and direct private-schema reads were denied. Both newer
tombstones marked restored content unavailable before commit; the real target
worker subsequently removed the quiz and account/Auth identity. Integrity checks
confirmed forced RLS, enabled application triggers, FKs and stored scoring/content.

Fresh password sign-in and target Auth recovery passed with the original user ID.
The recovery test generated and redeemed a fresh administrative recovery token,
changed the password and signed in again. It did **not** test outbound Gmail,
inbox delivery or the browser email callback. Those remain owner-deferred OPS-02
evidence. A source access token was rejected by the target (401); sessions,
refresh tokens, queued mail and ephemeral limits were not restored.

The first real attempt exposed PostgreSQL error 55006: deferred FK events were
pending when application triggers were re-enabled. The entire schema/data
transaction rolled back; the next attempt again required a fresh empty target.
The loader now drains and checks deferred constraints before re-enabling triggers,
preserving FK enforcement throughout. The corrected full drill and subsequent
encrypted-export regression pass. The helper refuses the source project, an
unexpected target reference, or a target containing application/Auth data.

## Reproduction and boundaries

The ignored local files hold the target connection, password, known fixture
credentials, authenticated receipts and private key reference. No such values are
published. The age identity remains outside the repository and was never uploaded.
The owner confirms an independent key copy; recovery from that copy has not been
separately tested.

```powershell
# Creates a deliberate source fixture once; refuses an existing fixture file.
node --env-file=.env scripts/operations/restore-fixture.mjs
# Dispatches once per label; ambiguous responses require inspection.
node --env-file=.env scripts/operations/prove-backup.mjs restore-drill
node --env-file=.env scripts/operations/restore-drill.mjs delete TARGET_PROJECT_REF
# Single-use clean-target write; never resets or overwrites a populated project.
node --env-file=.env scripts/operations/restore-drill.mjs restore TARGET_PROJECT_REF
node --env-file=.env scripts/operations/restore-browser.mjs TARGET_PROJECT_REF
```

These commands form a **controlled drill**, not a general incident recovery
command. The two known fixture tombstones establish this experiment's coverage.
They do not prove a complete global deletion-journal inventory after a real source
loss. The production restore gate therefore stays closed until that coverage,
provider configuration, delivered recovery/alerts and operational prerequisites
are verified. The target remains an unrouted drill environment; no claim of open
registration, scheduled daily execution, whole-account free headroom, 100-account
capacity, monthly scheduling or full M5 completion follows from this result.
