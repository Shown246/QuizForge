# QuizForge Implementation Plan and Task Tracker

**Version:** 1.0  
**Updated:** 17 November 2026  
**Scope:** Complete MVP / v1 implementation, verification, and pilot launch readiness  
**Current state:** M0–M4 and clean GitHub CI pass. M5 now has real private backup/journal receipts and a controlled clean-target Auth/application restore with desktop/mobile evidence; OPS-03 is complete. Global journal recovery coverage, scheduled operations, measured free capacity and remaining external launch gates are incomplete. The owner explicitly deferred live Gmail delivery testing. See [PROGRESS.md](./PROGRESS.md), the [restore evidence](./runbooks/RESTORE_DRILL_2026-11-17.md) and the [operations runbook](./runbooks/OPERATIONS.md). Hosted development remains Docker-free per [ADR 0001](./adr/0001-hosted-development.md).

Use this file to choose, execute, and track small implementation tasks. [ARCHITECTURE.md](./ARCHITECTURE.md) defines the boundaries agents must preserve; the [TDD](./QuizForge_MVP_TDD.md) defines detailed technical contracts; the [PRD](./QuizForge_MVP_PRD.md) defines product requirements. The [import schema](./docs/quizforge-import.schema.json) and [example](./docs/quizforge-import.example.json) remain the external format contract.

**Navigation:** [Working rules](#1-how-to-use-this-plan) · [Sequence and gates](#2-execution-sequence-and-milestone-gates) · [M0 foundation](#3-m0--foundation-contracts-and-database-boundaries) · [M1 workspace](#4-m1--identity-email-and-collections) · [M2 creation](#5-m2--import-authoring-and-library) · [M3 attempts](#6-m3--attempts-player-and-results) · [M4 progress/lifecycle](#7-m4--progress-deletion-and-retention) · [M5 operations](#8-m5--operational-readiness) · [Quality/release](#9-final-verification-and-release) · [Traceability](#10-requirement-coverage) · [Future work](#11-follow-up-work-and-plan-maintenance)

## 1. How to use this plan

### GUEST-01 — Local guest study workspace

- [x] Complete

**Owner:** Codex · **Kind:** CODE · **Evidence:** Implemented and verified locally
18 November 2026; see the guest section in [PROGRESS.md](./PROGRESS.md).

**Scope:** Owner-approved amendment: all study features in a browser-local
workspace; collections, quizzes, drafts, answers, results/history and preferences
expire seven days after their creation. Browser restart recovery, fixed deadlines,
cross-tab writes/clearing, explicit entry links and deletion on successful
registration/sign-in. No guest identity, study API write or database migration.
See [ADR 0002](./adr/0002-local-guest-workspace.md).

**Verify:** Unit scoring/expiry/storage tests; desktop/mobile guest journeys;
no guest study API requests; failed/successful auth boundaries; typecheck, lint,
production build and dependency boundaries. All pass; actual evidence follows
in PROGRESS. Auth success responses in the guest suite are mocked; this does
not claim hosted registration/email acceptance or a deployment.

**Browser CI follow-up:** The guest Exam journey waits for question two before
selecting its answer and verifies both answers are saved before submission.
See the [CI regression record](./PROGRESS.md#guest-exam-browser-ci-fix).

**CI trigger:** Start **Application checks** manually from GitHub Actions.
Select `main` to include the database job.
Both jobs passed the [local preflight](./PROGRESS.md#local-ci-preflight) on
Windows using CI's Node and npm versions.

### 1.1 Task records and status

Every task has a stable ID, completion checkbox, kind, explicit prerequisites, intended output, and acceptance evidence. An unchecked task is unfinished. Add an **Owner**, **State** (`IN_PROGRESS` or `BLOCKED`), and short note when claiming work; check the box only when the task meets its acceptance criteria. Preserve IDs when reordering tasks.

**Kinds:** `CODE` is implementation with focused checks; `VERIFY` is an integrated test, audit, or measured experiment; `EXTERNAL` requires account access, secrets, provider configuration, or an operator-controlled environment. A local mock/capture result does not complete an external verification task.

Dependencies are finish-to-start requirements for declaring the task complete. Work can begin against an agreed interface before a prerequisite finishes, but do not mark the dependent task done until it is integrated with the real prerequisite. `None` means no prior task is required. Dependencies may point to another milestone: the milestone grouping communicates purpose, not a rigid requirement to finish every preceding heading first.

Before starting, read applicable repository instructions, inspect current code and user changes, and check the relevant architecture/TDD sections. Claim one ready task, implement a coherent change, run relevant checks, then record evidence here. Do not start implementing the project merely because this plan exists; follow the active user request.

### 1.2 Shared definition of done

A task is complete when its deliverable exists, its prerequisites are integrated, its stated checks pass, and related documentation/contracts are updated. For code work, also require appropriate type/lint/build checks and relevant regression checks as available. Document the actual commands/results and migration needs; do not invent results or substitute mocks for database correctness.

Security and state invariants apply from the first working endpoint. Normal learner operations use the caller's JWT and restricted RPCs. New functions/tables need reviewed grants/RLS. Persist multi-record invariants in one transaction. Preserve drafts on errors, historical versions/results, idempotency, and disclosure-specific DTOs. These are part of each task, not optional hardening deferred to QA.

If a task becomes too large for one focused implementation/review, split it into newly numbered tasks and update dependents. Keep one owner for a migration sequence or shared contract change at a time; agree contracts before separate work streams modify their consumers. Do not add a second implementation of parsing, scoring, rendering, or ownership checks in a different feature.

### 1.3 Scope guardrails

Use the confirmed decisions and proposed engineering baselines with the distinction documented in ARCHITECTURE §1. Do not add account-count caps, paid upgrades, built-in AI calls, search, sharing, timers, shuffling, multi-answer questions, document uploads, rich media, offline support, or guaranteed cross-device unfinished-attempt resume. Search and the other excluded features belong to a later plan.

The MVP includes open verified registration, private study content, same-tab best-effort recovery, immutable versions, server scoring, Nodemailer/Gmail, and daily encrypted backups retained seven days. The 100-account / 10-concurrent-learner figures are test workloads, not product quotas.

## 2. Execution sequence and milestone gates

| Milestone | Task families | Exit gate |
|---|---|---|
| M0 Foundation | FND, CON, DB | Reproducible local build/tests; contracts executable; direct-table access denied and real-role owner isolation proven |
| M1 Workspace | AUTH, MAIL, COL | Local account/collection journeys work; deployed email evidence is tracked separately in OPS-02 |
| M2 Creation | IMP, QUIZ | Paste → reviewed repairs → edit/preview → atomic save → library works; versions and conflicts are correct |
| M3 Attempts | ATT, PLAY | Both modes produce one correct historical result; concurrency, retries, disclosure, and refresh recovery pass |
| M4 Progress/lifecycle | PROG, LIFE | Exact aggregates, history/trends, immediate deletion gates, durable purges, and retention work |
| M5 Readiness | OPS, QA, REL | Actual service configuration, measured quality/capacity, full restore, runbooks, and release gates pass |

Recommended main path: FND-01 → FND-02/FND-03 → test/contracts/roles → collection and identity slices → import/save/library → transactional attempts → player/results → progress/deletion → integrated quality and release. Follow each card's exact dependencies rather than treating this shorthand as the full graph.

Begin these risk checks as soon as their own dependencies are ready:

| Risk | Early work | Final evidence |
|---|---|---|
| Restricted roles/RLS fail under actual callers | DB-01, DB-03 | DB-06, QA-01 |
| Signed queued hook/Gmail cannot meet runtime/plan constraints | MAIL-01–MAIL-05; request OPS-01 setup early | OPS-02 |
| Hash/replay/lock behavior loses or duplicates a result | CON-03, DB-02, ATT-03–ATT-04 | ATT-06, PLAY-08 |
| Auth-linked exports/restoration are incomplete | OPS-03 after initial schema exists; repeat as schema evolves | OPS-06 |
| Independent deletion journal is not durable | LIFE-02 local adapter, OPS-04 external receipt | LIFE-04–LIFE-05, OPS-06 |

Independent work streams, once prerequisites are ready, include pure import/renderer contracts, UI primitives, identity/email, and backup/journal adapters. Avoid concurrent edits to shared migration/role/hash contracts. This plan does not require spawning multiple agents.

### 2.1 External inputs to prepare

OPS-01 owns the environment inventory: isolated Supabase/Vercel projects where available, production/test origins, a dedicated Gmail sender and credentials, hook/worker/encryption secrets, private GitHub workflow/storage access, backup public recipient/private-key custody, designated email recipients, and operator alert destination. Never write secret values into this file.

Local Supabase, synthetic data, and email capture support development while external setup is pending. An external blocker should not stop unrelated ready code tasks. Record the missing input, affected task IDs, and next action; do not silently replace the confirmed provider, spend money, share production secrets with previews, or reduce retention.

## 3. M0 — Foundation, contracts, and database boundaries

**Read:** ARCHITECTURE §1–8, §14–16; TDD §2–6, §11. Scope here is a secure executable foundation, not finished product screens.

### FND-01 — Pin the implementation toolchain

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** None

**Deliver:** Select supported Node.js/Next.js/React/TypeScript and the baseline libraries, package manager, Supabase CLI/database tooling, and test tools. Check primary release guidance at implementation time; record exact versions, runtime declarations, one lockfile, and justified deviations from proposed defaults.

**Verify:** A reproducible toolchain/bootstrap procedure is documented; no invented version/provider compatibility assumptions or paid requirements are introduced.

### FND-02 — Scaffold the application and module layout

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-01

**Deliver:** Create the Next.js App Router project, strict TypeScript configuration, CSS Modules, feature/server/shared boundaries, and executable lint/typecheck/build commands. Add only directories with real responsibility and retain existing design artifacts.

**Verify:** Clean install, typecheck, lint, and production build pass; a simple rendered application route works; privileged modules cannot be imported into browser code.

### FND-03 — Establish isolated hosted Supabase development and test data

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-01

**Deliver (owner-approved ADR 0001):** Add isolated hosted Supabase configuration, safe ordered migration commands, and synthetic two-owner verified/unverified account fixtures. Obtain test tokens without outbound email. Document the local app lifecycle and disposable fixture cleanup without production data, SMTP, Docker, or destructive hosted resets.

**Verify:** Application storage can be recreated transactionally, migrations are repeatable, and disposable Auth identities/tokens are obtained reproducibly without sending email. Actual deployed email remains an M1/M5 gate.

### FND-04 — Install meaningful test harnesses

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-02, FND-03

**Deliver:** Configure Vitest, real PostgreSQL tests with JWT/role fixtures and separate concurrent connections, and Playwright against the local app. Add synthetic fixture helpers and executable test commands.

**Verify:** A pure-rule test, real database role assertion, and rendered-route browser smoke check execute successfully; failure produces a nonzero result rather than a placeholder pass.

### FND-05 — Add validated configuration and Supabase client boundaries

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-02, FND-03

**Deliver:** Add placeholder-only `.env.example`, validated environment readers, browser/SSR caller client factories, and a separately restricted operational client. Follow the pinned SDK's session integration and explicit public configuration allowlist.

**Verify:** Missing required configuration fails safely; caller JWTs reach learner RPC adapters; no operational credentials enter browser bundles or preview defaults.

### FND-06 — Build the shared HTTP/security/error foundation

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-05

**Deliver:** Implement bounded body reading before parsing, request IDs, safe error/status mapping, private/no-store response helpers, origin/CSRF checks for browser mutations, and initial CSP/security headers. Keep raw-body machine-hook handling separate. Add content/token redaction at logging entry points.

**Verify:** Oversized/malformed requests, foreign origins, missing sessions, and safe errors behave as specified; private responses cannot enter shared caches; raw request bodies/secrets are not logged.

### FND-07 — Build accessible primitives and public/navigation shells

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-02

**Deliver:** Add semantic form controls, radio groups, dialogs, status/error/focus patterns, responsive layouts, the landing explanation, and navigation shells for Dashboard, Collections, My Quizzes, Progress, Settings, and Create Quiz. Protected shells gain actual authorization in AUTH-01.

**Verify:** Shells work by keyboard at mobile/desktop widths; forms expose labels/errors; landing explains the external AI → import flow without adding built-in generation.

### FND-08 — Wire baseline CI and developer instructions

- [x] Complete

**Owner:** Codex · **Evidence:** Clean GitHub application and database jobs pass in [run 44090196628](https://github.com/Shown246/QuizForge/actions/runs/44090196628), commit 119e3346. Actual unit/build/role/concurrency/export/browser evidence is recorded in PROGRESS; production readiness is separate.

**Kind:** CODE · **Depends on:** FND-04, FND-06

**Deliver:** Add reproducible CI jobs for current lint/type/build/unit/DB/browser checks and a developer README with exact local commands. Pin reviewed CI actions; isolate test secrets. Extend jobs as later suites appear rather than creating permanently skipped gates.

**Verify:** A clean runner executes current checks and reports failures; instructions reproduce local setup. CI does not connect to production or send production email.

### FND-09 — Refresh the application in dark mode

- [x] Complete

**Kind:** CODE · **Depends on:** FND-07

**Deliver:** Apply a shared dark theme to the public, guest, and account
interfaces. Refresh the landing page, navigation, form controls, lists, player,
and results using the existing routes and study workflows.

**Verify:** Check dark mode under a light system preference, keyboard skip
navigation, active navigation, narrow layouts, and existing guest study
journeys. Verification details are in [PROGRESS.md](./PROGRESS.md).

### CON-01 — Implement the shared import schema and semantic contract

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-04

**Deliver:** Compile the existing JSON Schema 2020-12 with Ajv 2020; share pure semantic validation/limits and canonical question types. Enforce zero-based integer indexes, Unicode code-point/UTF-8 bounds, normalized option distinctness, nonblank text, and unknown-field rejection without coercion/default insertion.

**Verify:** Example and positive/negative fixtures cover 1/100/101 questions, 2/6/7 options, every index boundary, Unicode/Bangla, normalization, nesting and byte limits, and bounded stable-path issue output.

### CON-02 — Implement strict parsing and reviewable repairs

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** CON-01

**Deliver:** Add token-aware parsing, duplicate-key rejection, source-offset mapping, one outer JSON/empty fence and BOM handling, plus only comment/trailing-comma repairs outside strings. Return original/corrected source and repair report; the UI must explicitly accept repairs before preview.

**Verify:** Strings/code/comment-like content stay unchanged; truncation, single quotes, unquoted names, mixed schemas, missing fields, and residual errors are rejected without guessing answers or invoking AI.

### CON-03 — Specify and prove canonical hash parity

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** CON-01, FND-03

**Deliver:** Define deterministic content/request/answer serialization and digest rules, optional/blank-field handling, hash versioning, and shared TypeScript/SQL fixtures. Exclude generated IDs/metadata from content hashes; preserve question/option order and wording.

**Verify:** TypeScript and PostgreSQL produce identical digests; object key ordering is irrelevant, array order is significant, unchanged content is stable, and behavior-changing request fields cause conflicts.

### CON-04 — Implement the single restricted Markdown renderer

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-07, FND-04

**Deliver:** Build the shared renderer for preview/editor/player/review with emphasis, lists, inline/fenced code, paragraphs and line breaks. Disable raw HTML, images/media, active links, remote fetches, and executable/custom plugins; show neutral missing-explanation text.

**Verify:** Malicious markup remains safe/readable, code never runs, no remote asset is fetched, and Bangla/code indentation and rendering parity are preserved.

### DB-01 — Establish roles, profiles, trusted Auth sync, and the account gate

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** FND-03, FND-04

**Deliver:** Migrate `app_private`, constrained NOLOGIN learner-RPC role, restrictive default grants, forced RLS, profile/account state, idempotent trusted Auth timestamp synchronization, and nonrecursive profile policies. Define/test shared normal-write and exclusive deletion account locks.

**Verify:** Real anonymous/verified/unverified/deleting callers behave correctly; direct private-table access is denied; users cannot self-verify; original registration timestamps survive repair.

### DB-02 — Add operation locks, deduplication, and atomic throttles

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-01, CON-03

**Deliver:** Implement restricted helpers/tables for persistent create/start keys, 24-hour edit/delete retries, payload hashes, atomic rate buckets, and the profile → ordered collections → quiz → attempt → answers lock protocol. Define replay-before-mutable-precondition behavior after current authorization/availability checks.

**Verify:** Matching concurrent requests deduplicate, changed payloads conflict, multiple connections share throttles, and account deletion excludes normal writes without lock-order inversion.

### DB-03 — Migrate collection, quiz, and immutable-version storage

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-02, CON-01

**Deliver:** Add collection/quiz/version tables, owner-composite FKs, deferred current-version pointer, revisions/create hashes, immutable-version protection, canonical SQL content validation, and bounded-list indexes. Generated question IDs are unique within each saved version.

**Verify:** Foreign-owner references fail through constraints and invalid canonical content fails the SQL validation helper; content cannot be updated; a quiz and its first version insert atomically; fresh/reset and upgrade migrations work. QUIZ-01 later proves these checks through the exposed mutation.

### DB-04 — Migrate attempts, answers, and first-party events

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-03

**Deliver:** Add pinned attempts, answer rows, lifecycle/mode/count constraints, start/submission hashes, title/scoring snapshots, event allowlists/deduplication, and history/expiry indexes. Add function/trigger checks for JSONB question membership and option bounds.

**Verify:** A pinned version belongs to the same quiz/owner; invalid question references/indexes/counts fail; checked/final rows have enforceable server-write boundaries; events cannot carry arbitrary content.

### DB-05 — Migrate durable operational storage

- [x] Complete

**Owner:** Codex · **Evidence:** Implemented and verified 2026-11-17; see task-specific commands/results in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-02

**Deliver:** Add encrypted email outbox, maintenance jobs, deletion ledger, operational status, state/lease/expiry fields, and due-work indexes with narrow operational grants. Keep outbox independent of an Auth-user FK; keep purge jobs viable after identity/content removal.

**Verify:** Learners cannot read operational payloads or claim jobs; leases and uniqueness are constrained; pending Auth transaction visibility cannot block durable enqueue through an FK.

### DB-06 — Prove database isolation and migration reproducibility

- [x] Complete

**Owner:** Codex · **Evidence:** Real-role isolation, fresh transactional schema reconstruction, repeat migrations and generated types pass locally and on the clean GitHub database runner in [run 44090196628](https://github.com/Shown246/QuizForge/actions/runs/44090196628). The full Auth-linked restore remains OPS-06.

**Kind:** VERIFY · **Depends on:** DB-03, DB-04, DB-05, FND-08

**Deliver:** Add a reusable two-owner/direct-RPC suite and grant/function inventory; generate database types for typed adapters. Test fresh database creation and upgrade fixtures in CI.

**Verify:** Every exposed function/signature has intentional execute grants/search path; private tables and answer keys are inaccessible through unintended routes; cross-owner read/write/reference attacks fail under real roles.

## 4. M1 — Identity, email, and collections

**Read:** PRD FR-ACC/FR-COL/FR-SET; TDD §3, §6, §10; ARCHITECTURE §9, §12. Local capture proves application behavior; OPS-02 separately proves deployed Gmail delivery.

### AUTH-01 — Add verified server identity and `/me`

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-01, FND-06

**Deliver:** Implement authoritative SSR identity/profile resolution, protected services/pages, trusted missing-profile repair, and `GET /api/v1/me`. Preserve the learner JWT and active/verified gate at every entry point rather than relying on layouts alone.

**Verify:** Anonymous, expired, unverified, deleting, and verified cases return the correct safe states; forged cookie claims cannot authorize content access.

### AUTH-02 — Implement signup and sign-in screens

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** AUTH-01, FND-07

**Deliver:** Add accessible email/password signup/sign-in, verification-required guidance, resend cooldown/retry states, and provider-supported bot-protection integration points. Use Supabase credentials/tokens without custom password storage or an account ceiling.

**Verify:** Local accounts can register/sign in; unverified users cannot study; errors preserve useful inputs without leaking another account's details. Production bot settings are verified in OPS-01/QA-01.

### AUTH-03 — Implement token landing, verification, and callbacks

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** AUTH-02

**Deliver:** Add approved-origin/path callbacks and explicit Continue before consuming signup/recovery tokens. Establish the supported SSR session, fixed redirects, no-referrer/token-query redaction, and expired/reused-link guidance.

**Verify:** Local captured tokens verify once; unapproved redirect destinations fail; landing GET/link scanning does not consume tokens automatically; token pages load no third-party scripts.

### AUTH-04 — Implement sign-out, session expiry, and account invalidation

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** AUTH-03

**Deliver:** Add sign-out cleanup/invalidation hooks for private state and same-origin tabs, session refresh integration, and same-origin reauthentication flow for pending actions. Establish account-scoped draft/cache invalidation interfaces consumed by IMP-04 and PLAY-06.

**Verify:** Expired sessions cannot write; sign-out/account change removes reachable private state across tabs; reauthentication never transfers a pending action to a different account.

### AUTH-05 — Implement password recovery and reset

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** AUTH-03, AUTH-04

**Deliver:** Add generic recovery requests, fresh-link/resend guidance, and password reset after Supabase token verification. Keep callback destinations configured and ordinary study access gated during account recovery.

**Verify:** Existing/nonexisting-address responses are non-enumerating; valid reset works in capture tests; expired/reused tokens fail safely; passwords/tokens never reach application logs or drafts.

### AUTH-06 — Connect authenticated workspace and settings shells

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** AUTH-01, AUTH-04, FND-07

**Deliver:** Wire authenticated navigation, initial dashboard/settings/account details, empty-state create actions, sign-out and recovery controls. Show persisted profile context without trusting client-supplied account identity; populate actual metrics later in PROG-02.

**Verify:** Verified users reach the workspace on a fresh browser session, unverified/signed-out users cannot, and navigation/settings are keyboard/mobile usable with no cached previous-owner data.

### AUTH-07 — Add recent-reauthentication proof for deletion

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** AUTH-05

**Deliver:** Define the supported reauthentication proof, validity window, and server verification helper for account deletion. Add accessible reauthentication UI and explicit consequence/confirmation contract without implementing the purge yet.

**Verify:** Fresh valid proof succeeds for the current owner; stale, forged, missing, and another-account proof fail; a client boolean or timestamp is insufficient.

### MAIL-01 — Implement encrypted outbox enqueue and templates

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-05, CON-03, FND-05

**Deliver:** Add authenticated encryption/key IDs, escaped signup/recovery templates, configured callback construction, event-ID/digest deduplication, and durable enqueue adapters. Never require an uncommitted Auth row or accept arbitrary recipients/body instructions from browser input.

**Verify:** Same event/same payload deduplicates, changed replay conflicts, enqueue failure is visible, stored payload is encrypted, and keys/token content are absent from logs.

### MAIL-02 — Implement the signed Supabase Auth email hook

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** MAIL-01, AUTH-03

**Deliver:** Add `POST /api/internal/auth-email`, raw-byte signature/timestamp verification, actual provider-action mapping to the allowlist, replay handling, body bounds, and commit-before-success behavior. Keep SMTP out of the hook runtime.

**Verify:** Forged/stale/unsupported/replayed-mismatched events are rejected; authentic events commit exactly one queue record; failed enqueue never returns success and no unawaited background send occurs.

### MAIL-03 — Implement leased Nodemailer delivery

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** MAIL-01, FND-06

**Deliver:** Build the transport adapter and machine-authenticated email worker with atomic leases, bounded batches/concurrency, send deadlines, and SMTP outcome persistence. Use the same message ID/token on retry; separate SMTP acceptance from inbox delivery.

**Verify:** Local SMTP capture receives escaped messages; competing workers cannot own the same live lease; transient failure/crash can retry without corrupting state. Do not claim exactly-once email.

### MAIL-04 — Add email eligibility, retries, budgets, and scheduler setup

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** MAIL-03

**Deliver:** Apply TDD retry/lease/token deadlines, Auth-commit visibility checks, deletion/obsolete-action cancellation, provider-aware rolling budgets, backlog bounds, and payload erasure. Add versioned scheduler/Vault configuration instructions without embedding secrets.

**Verify:** Uncommitted users are retried appropriately; expired/near-expiry/obsolete tokens are not sent; success/cancellation/expiry erases payload; stale workers cannot finalize another lease; budgets return recoverable states.

### MAIL-05 — Prove local Auth-to-queue delivery and failure recovery

- [x] Complete

**Owner:** Codex · **Evidence:** Existing hosted Auth-to-local-capture and fault evidence now has its FND-08 clean GitHub runner prerequisite, [run 44090196628](https://github.com/Shown246/QuizForge/actions/runs/44090196628). Real Gmail delivery remains OPS-02 and is deferred by the owner.

**Kind:** VERIFY · **Depends on:** MAIL-02, MAIL-04, AUTH-05, FND-08

**Deliver:** Wire local hook/worker scheduling and add integration fixtures for signup/resend/recovery, duplicate hooks, enqueue failure, accepted-send crash, expired leases, and payload cleanup. Document local versus real-provider evidence.

**Verify:** Local token journeys work through the custom hook/queue/capture path; faults remain retryable and bounded; hook latency excludes SMTP. Extend CI with the meaningful suite.

### COL-01 — Implement collection create/edit operations

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-03, AUTH-01

**Deliver:** Add restricted create/patch RPCs, service/adapters, and API handlers with name/description limits, persistent create keys, revision conflicts, retries, ownership, and account locks. Permit duplicate names.

**Verify:** Invalid/blank/oversized input fails; cross-owner writes fail directly and over HTTP; identical creates replay and stale/different-key-payload edits conflict without overwriting data.

### COL-02 — Implement collection list/detail projections

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** COL-01

**Deliver:** Add owner-scoped paginated collection summaries and the server service needed by collection detail, stable cursors, quiz counts, and no-answer-key projections. Coverage is connected in PROG-03.

**Verify:** Paging is bounded/deterministic; unknown and other-owner IDs are indistinguishable; counts reflect current membership without loading full question JSON.

### COL-03 — Build collection list/detail and create/edit UI

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** COL-01, COL-02, AUTH-06

**Deliver:** Connect collection forms/list/detail, descriptions/counts, create-quiz actions, empty states, and stale-edit reload/copy guidance to the real services. Retain form changes after failures.

**Verify:** Keyboard/mobile create → list → detail → rename works; successful writes are reflected; conflicts and network errors preserve useful input.

### COL-04 — Implement safe empty-collection deletion

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17, including real hosted Auth-to-hook-to-capture journeys; see [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** COL-03, DB-02

**Deliver:** Add confirmed revision/key deletion through RPC/API/UI with the shared membership lock and FK guard. Return `COLLECTION_NOT_EMPTY` or `DELETION_PENDING` appropriately; never cascade through quizzes.

**Verify:** Empty deletion returns bodyless `204`; duplicate retries are safe; concurrent create/move cannot bypass emptiness; a deleting-but-unpurged quiz still blocks removal.

## 5. M2 — Import, authoring, and library

**Read:** PRD FR-IMP/FR-QUIZ; TDD §4–6; ARCHITECTURE §7–8. Reuse CON validators/renderer/hash rules; the UI never certifies that its own content is valid.

### IMP-08 — Start Practice directly from Create Quiz

- [x] Complete

**Deliver:** Validate pasted JSON and automatically apply the existing token-aware repairs. Show remaining errors with the original source available for correction. Save to the selected collection and open Practice without an authoring preview. Keep question editing available from the library for saved quizzes.

**Verify:** Desktop and mobile Create Quiz flows cover malformed and repairable imports, answer visibility, scores, and results. Signed-in tests also exercise separate save and start retries and draft recovery. This task supersedes the Create Quiz preview and repair-acceptance steps in CON-02, IMP-02, IMP-03, IMP-05, and IMP-07.

**Evidence:** 53 unit tests and eight Playwright tests passed across guest and signed-in flows. See [PROGRESS.md](./PROGRESS.md).

### IMP-01 — Build the copyable prompt and example experience

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** CON-01, FND-07

**Deliver:** Add topic/difficulty/question-count controls, the TDD-compatible prompt, worked JSON example, clipboard/fallback behavior, and the brief AI-answer accuracy reminder. Keep controls within the schema limits.

**Verify:** Generated prompt/example consistently use zero-based indexes and supported fields; copy/fallback works by keyboard; no AI connection or content upload occurs.

### IMP-02 — Build paste, validation, and repair-review UI

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** CON-02, FND-07

**Deliver:** Add bounded paste/source editing, original/corrected-source views, explicit repair acceptance, stable actionable errors with source positions and issue totals, and revalidation on changes. Keep invalid content available for correction.

**Verify:** A fenced import is usable; allowlisted repairs require review; malformed/oversized/duplicate-key input cannot reach preview; strings and original source remain intact.

### IMP-03 — Build reusable structured question editing and preview

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** IMP-02, CON-04

**Deliver:** Show every question/option/key/explanation in preview and allow corrections using temporary editor IDs. Preserve ordering and correct-option identity deliberately on removals/reordering; require replacement when the correct option is removed.

**Verify:** Preview matches canonical content; editing cannot silently change the key; all content uses the shared safe renderer; missing explanations remain valid and readable.

### IMP-04 — Add bounded account-scoped authoring drafts

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** IMP-03, AUTH-04

**Deliver:** Add shared safe tab-storage primitives and import/editor envelopes with storage version, owner, source, accepted repair state, and draft fields. Handle quota/unavailable/malformed storage, explicit discard, sign-out/account invalidation, and unsaved-navigation warnings.

**Verify:** Same-tab refresh restores an eligible draft; another account cannot inherit it; storage failures retain in-memory work with clear recovery limits. Imported source stays private and no auth/operational secrets are stored.

### QUIZ-01 — Implement atomic quiz creation and save API

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** DB-04, COL-01, CON-03, AUTH-01

**Deliver:** Add canonical save envelope validation and the create RPC/service/API. Atomically create quiz, fresh-ID version, collection membership/current pointer, persistent key/hash, and authoritative save event with optional import-session attribution.

**Verify:** Invalid/foreign content fails even via direct RPC; a failed transaction leaves no partial quiz/version/event; identical retry returns the original resource and changed payload conflicts.

### QUIZ-02 — Implement library/detail/editor read contracts

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** QUIZ-01

**Deliver:** Add paginated owned quiz summaries, optional collection filtering, detail/current version metadata/recent attempt information, and separate owner-only editor content. Project safe fields positively and gate all paths on active quiz status.

**Verify:** Summary/detail responses contain no keys; editor does intentionally; pagination is stable and bounded; another owner/deleting quiz is unavailable on every read path.

### QUIZ-03 — Implement rename, metadata edits, and moves

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** QUIZ-02, COL-04

**Deliver:** Add revision/key-aware metadata patch services/RPC/API, same-owner destination checks, ordered old/new collection locks, relationship revalidation after locking, and clear conflicts. Metadata changes do not create versions or alter title snapshots.

**Verify:** Moves retain attempts/versions; foreign destinations fail; competing edits conflict; move-vs-empty-delete is safe; lost-response retries resolve before stale mutable preconditions.

### QUIZ-04 — Implement immutable content-version saves

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** QUIZ-03, CON-03

**Deliver:** Add content-version RPC/API with expected revision/base version, canonical validation/hash comparison, fresh per-version question IDs, and atomic version number/pointer/revision changes. An identical content save is a genuine no-op.

**Verify:** Concurrent stale saves cannot overwrite; old versions remain untouched; metadata/generated IDs do not affect content equality; rollback never leaves a dangling pointer or orphan version.

### QUIZ-05 — Build My Quizzes and quiz-detail screens

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** QUIZ-02, COL-03, AUTH-06

**Deliver:** Connect library/collection quiz listings, detail summaries, management navigation, empty states, paging, and version-aware Practice/Exam entry controls. PLAY-02 connects the actual start action.

**Verify:** Saved quizzes appear immediately in the chosen collection and overall library; summaries show title/count/available recent activity; no full keys are fetched for list/detail rendering.

### QUIZ-06 — Connect the saved-quiz editor and metadata UI

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** QUIZ-03, QUIZ-04, IMP-03, IMP-04, QUIZ-05

**Deliver:** Reuse the structured editor/renderer for persisted quizzes, rename/move controls, content saves, revision/version tracking, draft retention, and conflict reload/copy paths. Refresh the relevant private views only after confirmed success.

**Verify:** Metadata-only changes keep the version; content edits create a new one; conflicts/network errors retain edits; correct-option mapping stays accurate.

### QUIZ-07 — Prove authoring/version isolation and retry behavior

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** VERIFY · **Depends on:** QUIZ-04, QUIZ-06, DB-06

**Deliver:** Add integration/concurrent-edit coverage using synthetic pinned-attempt fixtures: rename/move, key correction, identical-content save, cross-owner references, and lost save responses.

**Verify:** Old pinned questions/title/key remain unchanged while future starts can use the revised version; stale saves conflict; matching creates/edits do not duplicate versions/events. Full player history evidence follows in PLAY-08.

### IMP-05 — Connect the full import-to-library save journey

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** IMP-01, IMP-03, IMP-04, QUIZ-01, QUIZ-05, COL-03

**Deliver:** Add required title/collection selection, approved canonical save submission, stable retry keys, save pending/error states, and success navigation. Retain work when a collection must first be created or save outcome is uncertain.

**Verify:** Prompt → paste → repair review → corrections → preview → save reaches the real library with matching order/key; failed saves preserve the draft and never claim success.

### IMP-06 — Add content-free import-session measurement

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** IMP-02, QUIZ-01, AUTH-01

**Deliver:** Add best-effort `POST /activity/import-started`, account-scoped deduplicated import-session UUIDs with 30-minute inactivity rotation, and successful-save attribution. Allowlist event attributes and use authoritative server times/save events.

**Verify:** Lost/duplicate client events do not affect saving or double-count operations; raw source, questions, answers, and keys never enter telemetry; account switches reset session attribution.

### IMP-07 — Verify the complete creation milestone

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M2 commands, migrations and acceptance evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** VERIFY · **Depends on:** IMP-05, IMP-06, QUIZ-07

**Deliver:** Add browser journeys for valid/fenced/repaired/invalid imports, Unicode/code rendering, corrections, missing explanations, payload boundaries, save retries, editor conflicts, and storage failure.

**Verify:** All creation acceptance criteria pass through real local services; no external AI or imported remote asset is contacted; schema/example/prompt remain aligned; integrate the stable journeys into CI.

## 6. M3 — Attempts, player, and results

**Read:** PRD FR-PLAY/FR-PRAC/FR-EXAM/FR-RES; TDD §6–8; ARCHITECTURE §5, §7, §10. Disabled buttons are UX, not the concurrency mechanism.

### ATT-01 — Implement pinned attempt start

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** QUIZ-04, DB-04, AUTH-01

**Deliver:** Define disclosure-specific attempt DTOs and start RPC/service/API with mode, expected version, persistent start key/hash, title snapshot, server timestamps/24-hour unfinished expiry, and one transactional start event.

**Verify:** A stale new start returns `QUIZ_UPDATED`; matching retries return the existing pinned attempt even after a later edit; changed key payload conflicts; start returns no keys/explanations.

### ATT-02 — Implement authoritative safe attempt reads

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** ATT-01

**Deliver:** Add owner-scoped attempt read RPC/API for safe in-progress questions plus permitted checked Practice state, or completed summary. Resolve active quiz/account and the pinned version, not the current version.

**Verify:** Unreviewed questions expose only ID/position/text/options; Exam has no feedback fields; expired owned attempts return the defined expiry state; unauthorized/unavailable content is hidden.

### ATT-03 — Implement atomic Practice check and lock

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** ATT-02

**Deliver:** Add Practice-only check RPC/API with attempt locking, pinned question/index validation, same-choice replay, changed-choice `ANSWER_LOCKED`, persisted correctness/time, and commit-before-feedback behavior.

**Verify:** Exam/expired/completed/ineligible checks fail; concurrent checks establish one authoritative choice; repeated same check returns stable feedback; a failed check does not create a phantom lock.

### ATT-04 — Implement atomic final submission and scoring

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** ATT-03, CON-03

**Deliver:** Validate exactly one answer per pinned question with explicit nulls, canonical answer hashes, checked-choice reconciliation, unanswered confirmation, and one transaction for final answers/counts/status/scoring version/time/completion event. Score selected unchecked Practice choices normally.

**Verify:** Invalid/duplicate/missing/foreign IDs/indexes fail; counts sum to total; incomplete work rolls back; identical completed retries work beyond unfinished expiry; changed retries conflict; no client score is accepted.

### ATT-05 — Implement completed results and quiz-history reads

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** ATT-04

**Deliver:** Add results/history RPC/services/APIs with full pinned review, selections, persisted counts/title/mode/date/scoring version, stable pagination, and explicit not-completed behavior. Derive percentages from stored integers without rescoring.

**Verify:** Pre-completion review is denied; an edited/renamed quiz cannot change old review/outcomes; history contains only completed eligible attempts across modes/versions; no cross-owner or deleting-quiz disclosure occurs.

### ATT-06 — Prove attempt concurrency, rollback, and replay

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** VERIFY · **Depends on:** ATT-05, DB-06

**Deliver:** Add separate-connection tests for same/different check races, check-vs-submit, same/different submits, response loss after commit, rollback before commit, expiry, version edits, event deduplication, and start replay after editing.

**Verify:** There is one final result/completion event, checked choices cannot be overwritten, counts/keys remain pinned, and valid repeated submissions remain retrievable after 24 hours. Add the suite to CI.

### PLAY-01 — Build the local player reducer and navigation shell

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** ATT-02, CON-04, FND-07

**Deliver:** Add ordered question rendering, single-option selection, previous/next/jump navigation, answer-status/current-total indicators, and explicit local per-question state. Keep safe questions separate from allowed checked feedback.

**Verify:** Selections survive navigation; null/unanswered remains explicit; keyboard/focus behavior is usable; reducer tests cover selection/navigation without relying on client answer keys.

### PLAY-02 — Connect mode selection and start conflicts

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** PLAY-01, ATT-01, QUIZ-05

**Deliver:** Wire quiz-detail Practice/Exam controls to new attempt starts, reuse the pending start key on retries, and show `QUIZ_UPDATED` guidance before starting unexpected content. Explain unfinished-work limits without presenting a timed exam.

**Verify:** Each deliberate retake gets a new attempt/key; a lost start response does not create duplicates; the player opens the actual pinned version/mode.

### PLAY-03 — Connect Practice checks and feedback

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** PLAY-02, ATT-03

**Deliver:** Add Check Answer, pending/retry states, committed correctness/key/explanation feedback, locked-choice display, and stale-tab reconciliation. Keep unchecked selected questions editable and feedback hidden before a successful check.

**Verify:** Same/different-choice retries follow server state; failed checks retain the choice without falsely showing success; checked state survives navigation and missing explanations have neutral text.

### PLAY-04 — Complete the Exam interaction policy

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** PLAY-02

**Deliver:** Connect Exam to the shared player while allowing local choice changes until submission and withholding all check/feedback UI. Prevent cosmetic/client mode changes from requesting forbidden server behavior.

**Verify:** Choices can be revised/navigated freely; no `/check` call, key, explanation, correctness flag, or feedback-derived state appears in pre-submit UI or serialized payloads.

### PLAY-05 — Connect final submission and uncertain-outcome recovery

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** PLAY-03, PLAY-04, ATT-04, AUTH-04

**Deliver:** Add unanswered count/confirmation, full ordered submission payload, frozen pending answers, retry/reconciliation, and same-origin reauthentication. Navigate to results only after commit is confirmed by response/retry/read.

**Verify:** Unanswered confirmation can return to the player; selected unchecked Practice choices are scored; response loss cannot cause a different payload to overwrite completion; lock conflicts reconcile explicitly.

### PLAY-06 — Add best-effort same-tab player recovery

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** PLAY-05, IMP-04

**Deliver:** Reuse shared safe storage primitives for versioned owner/attempt/pinned-version envelopes, unchecked choices, position, and frozen pending submit. Fetch authoritative state on refresh, merge server locks first, and clear incompatible/completed/discarded state.

**Verify:** Refresh, completed/expired/deleted attempts, malformed/quota-unavailable storage, account switching, sign-out, and two tabs reconcile correctly; no player answer-key/token cache or cross-device resume feature is added.

### PLAY-07 — Build completed summary, full review, and retry

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** CODE · **Depends on:** PLAY-05, ATT-05

**Deliver:** Show title snapshot/mode/date/counts/score, every pinned question with chosen/correct option and explanation, and back/retry controls. Retry starts a new attempt against the quiz's current expected version through PLAY-02.

**Verify:** The 2-correct/1-incorrect/2-unanswered example shows 40%; scores format consistently; historical review survives key/title edits; reopening results cannot mutate or rescore them.

### PLAY-08 — Verify both complete taking/review journeys

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M3 transactions, migrations and desktop/mobile evidence in [PROGRESS.md](./PROGRESS.md).

**Kind:** VERIFY · **Depends on:** PLAY-06, PLAY-07, ATT-06, QUIZ-07

**Deliver:** Add browser journeys for both modes, free navigation, checked/unchecked answers, unanswered completion, refresh/session loss, retry, two tabs, and edits during/after an attempt. Inspect HTML/RSC/network data for premature keys/explanations.

**Verify:** One committed result appears per attempt, historical review stays pinned, separate retakes survive fresh sign-in/device sessions, and failure paths retain/reconcile work without claiming success. Run in CI where deterministic.

## 7. M4 — Progress, deletion, and retention

**Read:** PRD FR-PROG/FR-ACC-06/FR-QUIZ-06/FR-SET; TDD §9–10, §12.3; ARCHITECTURE §11–13. Do not replace transactional source data with client events when calculating learner results.

### PROG-01 — Implement exact summary, recent, and coverage queries

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** ATT-05, COL-02, QUIZ-03

**Deliver:** Add progress summary/recent/collection-coverage RPC/services/APIs with consistent snapshots, active-quiz filters, exact mean of attempt percentages, stable pagination, and distinct-quiz coverage denominators. Use indexed queries without materialized aggregates initially.

**Verify:** 1/1 plus 1/9 averages to 55.6% displayed; no attempts/empty collection yield null; nonempty unattempted coverage is 0%; moves, edits, and deletion status follow the agreed semantics.

### PROG-02 — Connect Dashboard and Progress screens

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** PROG-01, PLAY-07, AUTH-06

**Deliver:** Populate counts, average attempt score, recent completed links, and useful empty/loading/error states. Refresh the private projections after confirmed completion, edits/moves, and deletion without shared caching.

**Verify:** New learners get clear next actions; returning learners see persisted results; a failed submit does not fabricate progress; labels do not claim verified subject mastery.

### PROG-03 — Connect quiz trends and collection coverage

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** PROG-02, COL-03, QUIZ-05

**Deliver:** Add chronological per-quiz history/trends with mode/version labels, readable chart/table values, and collection attempted/current counts/coverage. Link historical entries to their pinned review.

**Verify:** One attempt has no fabricated trend; repeated attempts do not inflate distinct-quiz coverage; moving/editing/deleting a quiz has the defined visible effects; keyboard/screen-reader access remains usable.

### PROG-04 — Implement minimal cohort measurement reports

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** IMP-06, ATT-05, DB-04

**Deliver:** Add restricted SQL/scripts and documentation for weekly active completers, seven-day activation, matched import/attempt completion, week-4 return, and repeat practice. Use original registration time, matured windows, `Asia/Dhaka` reporting weeks, and content-free allowlists.

**Verify:** Synthetic dated cohorts reproduce expected denominators and deduplication; deleted accounts/retained quiz events and 90-day retention are explained; missing import-start events are documented rather than treated as complete data.

### LIFE-01 — Build bounded maintenance-job orchestration

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** DB-05, FND-06

**Deliver:** Implement machine-authenticated maintenance route, atomic job claims/leases, bounded resumable steps, retry/backoff, terminal-state protection, and status/heartbeat updates. Keep external Auth/journal work outside SQL transactions.

**Verify:** Overlapping invocations and expired leases do not double-finalize work; stale workers cannot overwrite outcomes; failures persist a retryable safe state; learners cannot invoke maintenance privileges.

### LIFE-02 — Implement the independent deletion-journal contract

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** LIFE-01, CON-03, FND-05

**Deliver:** Add minimal UUID/request-ID tombstones, encryption and stable deduplication, a journal storage adapter/receipt contract, and a local durable test adapter. Require verified persistence independently of database snapshots; retain journal/tombstones 14 days and deletion-key protection for the retry window.

**Verify:** Failed/ambiguous storage never authorizes purge completion; identical retries deduplicate; no email/content is journaled. OPS-04 supplies and verifies the real private workflow/storage adapter.

### LIFE-03 — Implement immediate quiz-deletion gates and status API

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** QUIZ-03, LIFE-01, ATT-05

**Deliver:** Add revision/key/confirmation deletion RPC/API that atomically marks deleting, writes ledger/job, and returns `202`. Add owner-only deletion-job metadata reads and enforce active status on every quiz/version/attempt/progress path.

**Verify:** Quiz/history disappear immediately; new start/check/submit are denied; identical retries return the existing job without content; delete-vs-start/submit cannot resurrect or partially expose it.

### LIFE-04 — Implement journal-gated quiz purge

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** LIFE-03, LIFE-02

**Deliver:** Advance deletion only after a verified journal receipt, then transactionally remove answers/attempts, safely clear the pointer, remove versions/quiz, and finalize safe job metadata. Preserve required key/tombstone retention.

**Verify:** Crashes before/after journal or purge are retryable; no referenced-version/pointer FK fails; removed history cannot reappear; pending quizzes block collection removal until purge commits.

### LIFE-05 — Implement retryable account deletion end to end

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** AUTH-07, AUTH-04, LIFE-04, MAIL-04

**Deliver:** Add reauthenticated confirmed deletion request, exclusive account gate/profile mark, immediate access denial/sign-out/mail cancellation, journal persistence, workspace/events/payload purge, and administrative Auth deletion. Keep jobs/tombstones independent enough to finish after content/Auth removal.

**Verify:** New writes stop immediately; failure at each DB/journal/Auth step retries safely; completion requires live-data and identity removal plus journal receipt; no claimed cross-service atomic transaction or premature completion.

### LIFE-06 — Implement retention cleanup and expiry jobs

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** LIFE-05, ATT-06, MAIL-04, DB-02

**Deliver:** Add bounded scheduled expiry/cleanup for unfinished attempts, seven-day post-expiry drafts/answers, rate buckets, generic retry records, seven-day mail metadata, 90-day events, and eligible job/tombstone metadata. Document unspecified residual job retention explicitly.

**Verify:** Completed attempts and referenced versions survive normal cleanup; completed retries still work; token payloads and expired operational rows are removed on schedule; cleanup can resume without broad locks/data loss.

### LIFE-07 — Connect deletion UX, privacy wording, and lifecycle journeys

- [x] Complete

**Owner:** Codex | **Evidence:** Implemented and verified 2026-11-17; see M4 real-role, worker, production-browser and retention evidence in [PROGRESS.md](./PROGRESS.md) and the [lifecycle runbook](./LIFECYCLE.md).

**Kind:** CODE · **Depends on:** LIFE-04, LIFE-05, COL-04, PROG-03

**Deliver:** Add quiz/account confirmation, recent-reauthentication UI integration, pending/failed/completed quiz job states, settings controls, unavailable-content navigation, and clear active-data/backup/provider retention wording.

**Verify:** Confirm/cancel paths work by keyboard; pending versus purged is accurate; progress/history update immediately; account deletion clears reachable drafts; concurrent collection/move/delete and repeated failure journeys pass locally.

## 8. M5 — Operational readiness

**Read:** TDD §3.2, §10–13, §16.2; ARCHITECTURE §12–14. Start prerequisites/proofs early; final production readiness requires real-provider evidence, not a local substitute.

### OPS-01 — Prepare and verify isolated service environments

- [ ] Complete

**Owner:** Codex · **State:** IN_PROGRESS · Supabase project-scoped access, private GitHub repository, protected Vercel projects and separate clean-target restore are verified/configured. Owner confirmed independent backup-key custody, no saved GitHub payment method, initial account compute/storage and Supabase egress figures; full-workload capacity evidence is being measured. Production origins/bot controls, live email recipients/integration (owner-deferred) and remaining operating gates are pending; see [operations runbook](./runbooks/OPERATIONS.md).

**Kind:** EXTERNAL · **Depends on:** FND-01

**Deliver:** Inventory/configure available free test/production Supabase, Vercel, private GitHub workflow/storage, Gmail sender, designated recipients, alert destination, origins/region, and secrets/key custody. Verify current eligibility/quotas; use local/CI isolation if no test project slot exists. Record settings and secret references only.

**Verify:** Previews cannot access production data/SMTP; callbacks are allowlisted; Gmail credentials are supported; seven-day backups plus 14-day journal fit a zero-spend plan; no invitation/account ceiling or paid resource is introduced.

### OPS-02 — Prove deployed Gmail verification and recovery

- [ ] Complete

**Owner note (2026-11-17):** Live email testing is pending at the owner's explicit request. Gmail TLS/authentication was verified locally without sending a message; this does not prove deployed delivery or recovery.

**Kind:** EXTERNAL · **Depends on:** OPS-01, MAIL-05, AUTH-03

**Deliver:** Deploy the real hook/worker integration to an isolated configured environment, enable the protected scheduler, and exercise signup/resend/recovery using designated recipients. Record signature configuration, actual action mapping, timing, token behavior, and retry/SMTP acceptance versus inbox delivery.

**Verify:** Messages traverse Supabase → durable queue → awaited Nodemailer/Gmail; links verify/reset successfully; expired/obsolete jobs are cancelled; hook/function limits and sending budget fit observed behavior. Do not mark complete using SMTP capture alone.

### OPS-03 — Build and prove the encrypted export/restore foundation

- [x] Complete

**Owner:** Codex · **Evidence:** Real private backup run 44101609406 restored into empty isolated PostgreSQL 17.12 target `rfryfvfotojnjhtxriep` using 39 archived migrations. Original Auth IDs/linkage, roles/RLS/triggers, pinned history/scores, fresh sign-in/Auth recovery and two-owner isolation pass; both newer independently verified deletions replayed and purged. Desktop/mobile application checks pass. [Exact evidence and limits](./runbooks/RESTORE_DRILL_2026-11-17.md); full production recovery remains OPS-06.

**Kind:** CODE · **Depends on:** DB-06, FND-05

**Deliver:** Add pinned supported export scripts, explicit application/Auth object inclusion/exclusion, consistent snapshot, migration/role/policy capture, manifest/counts/hashes, encryption, plaintext cleanup, and local restore instructions. Start with the initial schema and extend export fixtures as features land.

**Verify:** A synthetic encrypted export restores original Auth IDs/account linkage, roles/RLS, owned records, and sampled historical counts into a clean local target; sessions/mail payloads/rate buckets/expired drafts are excluded as designed. Record the exact tested managed Auth tables/tools.

### OPS-04 — Integrate the independent private deletion journal

- [ ] Complete

**Owner:** Codex · **State:** IN_PROGRESS · Private encrypted artifact workflow/adapter pass contract tests and an actual synthetic dispatch/download/hash/decrypt/stable-retry proof (artifact 14331544854, 14-day expiry metadata). OPS-01/03 prerequisites, full restore coverage and production scheduling remain gates.

**Kind:** EXTERNAL · **Depends on:** OPS-01, LIFE-02, OPS-03

**Deliver:** Implement/configure the restricted private journal workflow/storage adapter, stable request IDs, encryption before artifact storage, receipt verification, retries, and 14-day retention. Keep artifacts independent of database snapshots and out of tracked Git history.

**Verify:** A completed dispatch alone is insufficient; an actual durable artifact receipt is checked. Missing storage/ambiguous responses block purge completion, repeated requests deduplicate, and no plaintext/content/secrets are published.

### OPS-05 — Enable daily encrypted backups and retention

- [ ] Complete

**Owner:** Codex · **State:** IN_PROGRESS · Actual manual private backup runs 44098558421 and 44101609406 pass upload/download/hash/retention/heartbeat and local decryption. Owner confirms an independent key copy, GitHub $0.28/$12 included compute and rounded 0/0.5 GB storage. BACKUPS_ENABLED=true is owner-enabled; MONITORING_ENABLED remains unset. Full-workload local archive measures 16,771,326 bytes; owner updated the private secret to 20 MiB/archive and a 400 MB artifact allocation. Full-workload private run 44164344551 passes upload/read-back/heartbeat and local decryption (17,423,200 ciphertext bytes); actual scheduled-run evidence remains required; see [capacity evidence](./runbooks/CAPACITY_2026-11-18.md).

**Kind:** EXTERNAL · **Depends on:** OPS-01, OPS-03

**Deliver:** Configure private scheduled/manual backup workflow at the TDD time, seven-day encrypted retention, zero-spend controls, upload verification, status/heartbeat recording, and failure reporting. Record complete-set storage/runner usage with headroom.

**Verify:** A real manual run and scheduled execution produce retrievable private encrypted archives; success follows confirmed upload/manifest verification; missing secrets/failure are visible; delayed schedules do not imply a guaranteed recovery point.

### OPS-06 — Perform a full application and deletion-aware restore drill

- [ ] Complete

**Owner:** Codex · **State:** IN_PROGRESS · Controlled three-owner clean-target restore, two newer independent deletions, original Auth IDs, fresh sign-in/Auth recovery, historical review/progress and desktop/mobile checks pass. [Evidence](./runbooks/RESTORE_DRILL_2026-11-17.md). Global independent journal completeness, delivered recovery (owner-deferred), configuration/scheduling and OPS-04/05 prerequisites remain gates; no traffic switch occurred.

**Kind:** VERIFY · **Depends on:** OPS-04, OPS-05, LIFE-07, PLAY-08, PROG-04

**Deliver:** Restore representative application/Auth data to a clean isolated compatible target, replay newer independent account/quiz tombstones, recreate configuration deliberately, invalidate sessions, and execute the maintenance-mode recovery runbook.

**Verify:** Sign-in/fresh recovery, two-owner isolation, pinned review/scores/progress, enabled RLS/triggers, and deletion replay pass; unavailable/unverifiable journal keeps data inaccessible; old mail is not replayed. Record recovery cutoff/duration and schedule monthly drills.

### OPS-07 — Implement operational monitoring and alert rules

- [ ] Complete

**Owner:** Codex · **State:** IN_PROGRESS · Service-only aggregate status, redacted outcomes, thresholds, maintenance mode and restricted monitor route implemented and tested. Real private monitor run 44104921894 correctly fails on safe readiness codes, and the owner confirms receipt of its notification. MONITORING_ENABLED stays off while intentionally deferred mail/worker setup and other provider/prerequisite gates remain.

**Kind:** CODE · **Depends on:** OPS-02, OPS-05, LIFE-06, PROG-02

**Deliver:** Add restricted status queries and redacted structured metrics for save/submit/conflict/isolation failures, outbox age/retries, maintenance, backups, database/transfer/storage/runner/mail budgets. Configure five-minute mail age, 26-hour backup heartbeat, and 70/85/95% capacity thresholds.

**Verify:** Synthetic faults/thresholds trigger intended alerts without private content; logs retain only configured safe fields; status checks remain operator-only; short-lived application logs and provider differences are documented.

### OPS-08 — Finalize tested runbooks and the capacity response

- [ ] Complete

**Owner:** Codex · **State:** IN_PROGRESS · [Runbook](./runbooks/OPERATIONS.md) records implemented commands, retention, recovery/key boundaries, free-service compatibility and external gates. Owner-confirmed notification delivery and the controlled restore pass; [capacity measurements](./runbooks/CAPACITY_2026-11-18.md) record actual workload limitations. Another-operator walkthrough, accepted load results, complete recovery coverage and task prerequisites remain required.

**Kind:** VERIFY · **Depends on:** OPS-02, OPS-04, OPS-05, OPS-07, QA-05, LIFE-07

**Deliver:** Finalize deploy/rollback, mail failure, worker retry, deletion failure, backup/restore, secret rotation/key recovery, retention, and capacity-response runbooks using actual measurements/settings. Verify alerts reach the chosen operator destination and privacy wording matches real retention.

**Verify:** Another operator can identify/retry a failed job and locate the latest verified backup using the runbooks; capacity responses preserve saved history, open registration, free-only operation, and seven-day backups unless explicitly changed by the owner.

## 9. Final verification and release

**Read:** PRD §10–11, §14–15; TDD §11.4, §13–16; ARCHITECTURE §14–17. Existing task checks remain required; these tasks close cross-feature gaps rather than postponing testing until the end.

### QA-01 — Audit cross-feature security, disclosure, and races

- [ ] Complete

**Kind:** VERIFY · **Depends on:** PLAY-08, LIFE-07, DB-06, MAIL-05, OPS-01

**Deliver:** Audit actual HTTP/RPC/grants/RLS, HTML/RSC/prefetch/cache disclosure, origin/CSRF, callback/token logs, dependency/renderer behavior, bot protection, throttles, machine credentials, and deletion/start/check/submit/move races.

**Verify:** Two-owner direct/API/browser attacks fail; no early Exam/unreviewed Practice keys or private shared cache; invalid machine requests fail; active/deleting gates and account-exclusive locks hold under real concurrent connections. Fix findings before completing.

### QA-02 — Verify accessibility across the learning loop

- [ ] Complete

**Kind:** VERIFY · **Depends on:** IMP-07, PLAY-08, PROG-03, LIFE-07

**Deliver:** Perform automated and manual keyboard/representative assistive-technology checks for signup, import/errors/repair dialogs, navigation/radios, feedback announcements, results/charts, recovery, and destructive confirmation.

**Verify:** Core workflows meet the WCAG 2.2 AA target: labels/focus/contrast/touch targets and non-color statuses are usable; chart values are readable; findings are corrected and evidence recorded.

### QA-03 — Verify responsive layouts and supported browsers

- [ ] Complete

**Kind:** VERIFY · **Depends on:** QA-02

**Deliver:** Check current supported Chrome/Edge/Firefox/Safari, Android Chrome/iOS Safari, and narrow-mobile/tablet/desktop layouts. Include Unicode/code text, 100-question navigation, dialogs, keyboard scrolling, storage failure, and leave-page limitations.

**Verify:** All core flows remain usable without clipped controls/content; actual tested browser/device versions and limitations are recorded; no unsupported guaranteed refresh/closed-tab behavior is claimed.

### QA-04 — Build representative load data and scenarios

- [x] Complete

**Owner:** Codex · **Evidence:** Guarded isolated generation created and verified 100 synthetic owners, 2,000 quizzes, 4,000 versions, 20,000 completed attempts and 400,000 answers through restricted application RPCs. Configurable actual Auth/HTTP mixed scenarios assert scores, immutable review, progress, disclosure, same-submit retry and cross-owner denial; separate 100-question/exact-2 MiB browser fixtures exercise validation. Preparation is separate from measured normal throttling. [Commands, safety guards and measurement limits](./runbooks/CAPACITY_2026-11-18.md). Performance acceptance remains QA-05.

**Kind:** CODE · **Depends on:** PLAY-08, PROG-03, FND-08

**Deliver:** Add isolated synthetic data generation for 100 accounts, up to 20 quizzes/account, average 20 questions, two versions, ten completed attempts/quiz, and separate maximum payload/question fixtures. Add reproducible mixed read/import/check/submit/progress load scenarios.

**Verify:** Dataset invariants and score/version ownership are valid; scenario concurrency is configurable and uses real authorized operations; it cannot accidentally target production or send user email.

### QA-05 — Measure load, capacity, and import responsiveness

- [ ] Complete

**Latest investigation:** Three bounded probes isolate a mutation-path slowdown
with active swap paging, even without Vercel or the large dataset. Limiting four
in-flight diagnostic calls improves progress p95 from 8,989 to 966 ms and submit/retry
to 1,283 ms; check remains 1,102 ms. All thirty temporary identities are cleaned.
The owner set the managed Data API pool to four. Its unthrottled 900-call probe
passes with progress/check/submit-retry p95 487/104/290 ms and all fixtures cleaned.
The full representative hosted rerun now passes: 900.593 seconds, 7,270 requests, 750 completed cycles, zero errors or correctness defects; read/check/submit p95 339/267/492 ms. All 100 workload fixtures are cleaned.
[Checkpoint and next action](./runbooks/PERFORMANCE_INVESTIGATION.md).

**Owner:** Codex · **State:** IN_PROGRESS · The second real hosted 900-second run retained all ten learners, completing 481 cycles with zero failed scoring/isolation/data-loss assertions. It still fails: 80/4,745 unexpected requests (1.686%) and p95 read/check/submit 5,929/2,415/7,936 ms. Ordinary 100-question hosted mobile-emulated repaint is 115–239 ms; exact 2 MiB input remains slow. Test project is paused and original bypass revoked. Representative private backup run 44164344551 and local decryption pass; all 100 load fixtures are cleaned. OPS-07/live email prerequisites remain owner-deferred. [Evidence](./runbooks/CAPACITY_2026-11-18.md).

**Kind:** VERIFY · **Depends on:** QA-04, OPS-07

**Deliver:** Run 10 concurrent mixed learners for at least 15 minutes; record p50/p95, unexpected errors, cold starts, database/transfer pressure, actual backup size, and representative Bangladesh/mobile observations where possible. Measure 100-question validation responsiveness separately.

**Verify:** Assess ≤1-second p95 read/check, ≤2-second p95 submit, <1% unexpected errors, zero scoring/isolation/data-loss defects, and workable free-budget backup retention. Fix measured blockers; use a Web Worker/query optimization only when evidence warrants it. Record unmet targets explicitly.

### QA-06 — Validate representative first-time and returning journeys

- [ ] Complete

**Kind:** VERIFY · **Depends on:** REL-02, QA-01, QA-03

**Deliver:** Walk representative learners/testers through PRD J-01–J-05 on the isolated release candidate: signup, organize/import/correct/save, Practice/Exam, review/retry/progress, edits/moves, fresh-device saved-content access, and understandable errors/deletion consequences.

**Verify:** Designated testers can complete the intended flows without assistance; issues are recorded and resolved or explicitly dispositioned without silently dropping P0 requirements.

### REL-01 — Complete CI, migration compatibility, and rollback rehearsal

- [ ] Complete

**Kind:** VERIFY · **Depends on:** FND-08, IMP-07, PLAY-08, PROG-04, LIFE-06, OPS-03, QA-01

**Deliver:** Make all required deterministic checks release gates, test fresh/upgrade databases and generated types, inspect exposed function changes/default grants, and rehearse additive migration → compatible app deployment → compatible application rollback. Define bounded resumable backfill procedures where needed.

**Verify:** Existing data/history/keys survive upgrade fixtures; the previous app remains compatible during rollout; a forward-fix/incident restore path is documented; no applied migration is rewritten or blindly reversed.

### REL-02 — Deploy an isolated complete release candidate

- [ ] Complete

**Kind:** EXTERNAL · **Depends on:** REL-01, OPS-01, OPS-02, QA-03

**Deliver:** Deploy the full candidate with isolated test data/secrets, actual regions/origins/hooks/schedules/headers, fixed migration/commit versions, and explicit separation from production. Record the candidate reference for the project's authorized reviewers/testers.

**Verify:** Deployed smoke tests cover import, both modes, results, progress, isolation, email, and worker authentication; production data/SMTP are not accidental preview fallbacks. Candidate is ready for QA-06.

### REL-03 — Execute production migration, smoke checks, and launch gate

- [ ] Complete

**Kind:** EXTERNAL · **Depends on:** REL-02, QA-05, QA-06, OPS-06, OPS-08

**Deliver:** In the authorized release scope, obtain a verified encrypted pre-release backup, apply compatible production migrations, deploy the pinned build, configure/verify production email/jobs/origins, and complete every TDD §16.2 launch prerequisite before opening registration.

**Verify:** Designated-account production smoke/isolation checks pass; latest backup/independent journal/alerts are healthy; no account-count ceiling or paid upgrade exists; privacy wording and seven-day retention are correct. Record the release commit, migration, evidence, and outstanding explicitly accepted operating limits.

### REL-04 — Record handoff and recurring pilot maintenance

- [ ] Complete

**Kind:** CODE · **Depends on:** REL-03

**Deliver:** Record final commands/settings/runbooks/owners, completed-task evidence, actual operating limits, incident contacts, monthly restore/accessibility/regression review, and dependency/provider-capacity review cadence. Move non-MVP discoveries into a separate prioritized backlog.

**Verify:** The next agent can identify the deployed commit/schema, run local checks, rotate/recover required configuration through documented custody, find backup/journal status, and choose the next authorized task without inferring missing setup.

## 10. Requirement coverage

The following maps every P0 functional requirement to implementation/verification tasks. Group-level operational work also follows the TDD launch checklist; coverage is not evidence that a task is complete.

| PRD requirement | Principal tasks |
|---|---|
| FR-ACC-01 | AUTH-02, AUTH-03, OPS-02 |
| FR-ACC-02 | AUTH-02, AUTH-04 |
| FR-ACC-03 | AUTH-05, OPS-02 |
| FR-ACC-04 | AUTH-06, QUIZ-05, PLAY-07, QA-06 |
| FR-ACC-05 | DB-01, DB-06, QA-01 |
| FR-ACC-06 | AUTH-07, LIFE-05, LIFE-07 |
| FR-COL-01 | COL-01, COL-03 |
| FR-COL-02 | COL-02, COL-03 |
| FR-COL-03 | COL-01, COL-03 |
| FR-COL-04 | COL-04, LIFE-07 |
| FR-COL-05 | COL-02, PROG-03 |
| FR-IMP-01 | IMP-01 |
| FR-IMP-02 | IMP-01 |
| FR-IMP-03 | IMP-02 |
| FR-IMP-04 | CON-02, IMP-02 |
| FR-IMP-05 | CON-01, CON-02, IMP-02 |
| FR-IMP-06 | IMP-03 |
| FR-IMP-07 | IMP-05 |
| FR-IMP-08 | QUIZ-01, QUIZ-05, IMP-05 |
| FR-IMP-09 | CON-02, IMP-07 |
| FR-QUIZ-01 | QUIZ-02, QUIZ-05 |
| FR-QUIZ-02 | QUIZ-02, QUIZ-05 |
| FR-QUIZ-03 | QUIZ-05, PLAY-02 |
| FR-QUIZ-04 | QUIZ-03, QUIZ-06 |
| FR-QUIZ-05 | QUIZ-04, QUIZ-06 |
| FR-QUIZ-06 | LIFE-03, LIFE-04, LIFE-07 |
| FR-QUIZ-07 | QUIZ-07, ATT-05, PLAY-08 |
| FR-PLAY-01 | PLAY-02 |
| FR-PLAY-02 | PLAY-01, CON-04 |
| FR-PLAY-03 | PLAY-01 |
| FR-PLAY-04 | PLAY-01 |
| FR-PLAY-05 | PLAY-01 |
| FR-PLAY-06 | ATT-04, PLAY-05, PLAY-07 |
| FR-PLAY-07 | ATT-01, ATT-06, PLAY-08 |
| FR-PLAY-08 | IMP-04, PLAY-06 |
| FR-PRAC-01 | ATT-03, PLAY-03 |
| FR-PRAC-02 | ATT-03, PLAY-03 |
| FR-PRAC-03 | ATT-03, ATT-06, PLAY-03 |
| FR-PRAC-04 | PLAY-01, PLAY-05 |
| FR-PRAC-05 | ATT-04, PLAY-08 |
| FR-EXAM-01 | ATT-02, PLAY-04, QA-01 |
| FR-EXAM-02 | PLAY-04 |
| FR-EXAM-03 | PLAY-05 |
| FR-EXAM-04 | ATT-05, PLAY-07 |
| FR-RES-01 | ATT-05, PLAY-07 |
| FR-RES-02 | ATT-04, PLAY-07 |
| FR-RES-03 | ATT-05, PLAY-07 |
| FR-RES-04 | PLAY-02, PLAY-07 |
| FR-RES-05 | ATT-05, PLAY-08, LIFE-07 |
| FR-PROG-01 | AUTH-06, PROG-02 |
| FR-PROG-02 | PROG-01, PROG-02 |
| FR-PROG-03 | PROG-01, PROG-02 |
| FR-PROG-04 | ATT-05, PROG-03 |
| FR-PROG-05 | PROG-01, PROG-03 |
| FR-PROG-06 | PROG-02, PROG-03 |
| FR-SET-01 | AUTH-06 |
| FR-SET-02 | AUTH-07, LIFE-05, LIFE-07 |
| FR-SET-03 | LIFE-07, OPS-08 |

| Cross-cutting requirement | Principal tasks |
|---|---|
| Safe content/format contract and Unicode | CON-01–CON-04, IMP-07 |
| Immediate denial on deletion and transactional lifecycle | DB-02, LIFE-01–LIFE-07, QA-01 |
| Same-tab recovery/session expiry/storage failure | AUTH-04, IMP-04, PLAY-05–PLAY-06, PLAY-08 |
| Minimal pilot analytics/cohorts | DB-04, IMP-06, PROG-04 |
| Auth email durability/provider delivery | MAIL-01–MAIL-05, OPS-02 |
| Free-service capacity/open registration | OPS-01, OPS-07–OPS-08, QA-05, REL-03 |
| Encrypted backups/independent journal/complete restore | LIFE-02, OPS-03–OPS-06 |
| Mobile/accessibility/browser support | FND-07, QA-02–QA-03, QA-06 |
| Reproducible CI/migrations/compatible upgrades | FND-08, DB-06, REL-01–REL-03 |

## 11. Follow-up work and plan maintenance

### 11.1 Out of the MVP task list

Track search (FR-QUIZ-08), duplication/tags, file imports, more flexible formats, social/sharing/team features, built-in AI, timers/shuffling, cloud continuation, richer media/questions, payments, and advanced recommendations in a separate future backlog. Their appearance in the PRD roadmap does not make them a prerequisite for v1.

### 11.2 Adding a feature, fix, or upgrade

Read ARCHITECTURE §16 and identify the product requirement, owning module, affected invariants, and compatibility impact first. Add a new stable task ID with explicit prerequisite IDs and acceptance evidence. Reuse completed foundations instead of reopening unrelated tasks; a new defect receives its own task linked to the original evidence.

For an upgrade, include primary migration/release guidance review, runtime/provider compatibility, lockfile/generated-type changes, relevant security/contract regressions, migration/backfill and rollback, retained historical/scoring/hash/storage contracts, and documentation. Product behavior changes need a recorded product decision; routine engineering choices that preserve requirements use ordinary review.

Task template for future additions:

```markdown
### <family>-<number> — <one concrete outcome>

- [ ] Complete

**Kind:** CODE / VERIFY / EXTERNAL · **Depends on:** <existing task IDs or None>

**Deliver:** <bounded change, owning paths/module, contracts to preserve>

**Verify:** <observable acceptance evidence and relevant failure/concurrency cases>

**Owner/state:** <when claimed; describe a blocker and next action if applicable>

**Evidence:** <when done: commit/files, commands/results, migration or deployment reference>
```

When closing a task, add concise evidence below its card and check the box. When a new dependency or scope decision appears, update affected cards and the coverage table. Never mark a task complete because a document/mock exists when its acceptance criteria require a real transaction, browser journey, provider integration, measured load, or restore drill.

**Initial next action:** Start FND-01. After it is complete, FND-02, FND-03, and OPS-01 are ready independently. No implementation task has been started or completed by creating this file.
