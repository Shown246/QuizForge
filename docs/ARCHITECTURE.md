# QuizForge Architecture and Engineering Guide

**Version:** 1.0  
**Updated:** 17 November 2026  
**Applies to:** MVP / v1 and subsequent changes until superseded  
**Audience:** Coding agents, maintainers, reviewers, and QA  
**Implementation status:** M0 foundation is implemented with a Next.js scaffold, executable contracts, restricted PostgreSQL storage, and verification harnesses. M1 identity, queued email and collections are implemented and verified locally, including real hosted Auth hook-to-SMTP-capture journeys. Actual GitHub CI and deployed Gmail evidence remain separate gates. Development uses an isolated hosted Supabase project without Docker, as approved in [ADR 0001](./adr/0001-hosted-development.md).

This is the starting point for implementing or upgrading QuizForge. It translates the [Technical Design Document v0.1](./QuizForge_MVP_TDD.md) into module boundaries, invariants, transaction rules, and a change workflow. Read the relevant TDD section for the full contract before changing a feature.

**Quick navigation:** [Invariants](#2-product-and-architectural-invariants) · [Module layout](#4-repository-layout-and-module-ownership) · [API contracts](#5-api-contracts-validation-and-disclosure) · [Database](#6-data-model-and-database-security) · [Transactions](#7-transactions-concurrency-revisions-and-retries) · [Releases/upgrades](#14-environments-configuration-releases-and-upgrades) · [Agent workflow](#16-workflow-for-coding-agents) · [Review checklist](#17-implementation-milestones-and-review-checklist)

## 1. Authority and how to use this guide

**Guest-mode amendment (18 November 2026):** The owner approved a local-only
guest workspace with full study features and fixed seven-day data retention.
Guest checking/scoring/recovery are browser-local exceptions to INV-02/06/07/14;
account verification, database isolation and server scoring stay unchanged.
See [ADR 0002](./adr/0002-local-guest-workspace.md) for expiry, tab concurrency,
auth-transition deletion and browser cleanup limits.

### 1.1 Sources of truth

| Source | Authority |
|---|---|
| Explicit, applicable product-owner instructions | Changes to previously agreed scope or behavior; record the resulting decision in project documents |
| [MVP PRD v1.1](./QuizForge_MVP_PRD.md) | User-facing requirements, priorities, journeys, and acceptance criteria |
| [MVP TDD v0.1](./QuizForge_MVP_TDD.md) | Confirmed decisions D-01–D-20, technical contracts, and proposed engineering defaults |
| [Import JSON Schema](./docs/quizforge-import.schema.json) | Normative external JSON structure; semantic rules additionally come from TDD §4 |
| [Import example](./docs/quizforge-import.example.json) | Worked fixture that must remain valid against the schema |
| This document | Implementation organization and maintenance rules derived from those sources |
| Future architecture decision records | Reasons for reviewed deviations; they must identify which baseline decisions they supersede |

The TDD explicitly supersedes older assumptions about admission and email: registration is open with no application-imposed account-count ceiling, and authentication email uses Nodemailer through Gmail SMTP. The 100-account / 10-concurrent-learner figures are test targets.

**Status vocabulary:**

- **Confirmed constraint:** Product behavior or a confirmed TDD decision. Preserve it unless the owner changes it.
- **Engineering baseline:** A TDD proposal used as the default implementation path. It is concrete guidance, not a claim that every library, limit, or infrastructure detail was individually approved.
- **Guide refinement:** Organization or implementation detail added here to make the baseline executable. Review a refinement against the PRD/TDD before relying on it.
- **Deployment gate:** A fact to verify or a setting to choose before launch, such as supported releases, provider quotas, credentials, region, or notification destination.

Unless explicitly identified as confirmed, directory layouts, naming conventions, adapter interfaces, and process rules below are engineering baselines or guide refinements. Their use does not convert TDD proposals into confirmed product decisions. Routine refinements that preserve requirements can proceed through normal engineering review. Surface genuine contradictions and product changes; do not silently weaken a security or historical-data invariant.

### 1.2 Agent reading path

1. Read this guide and any applicable `AGENTS.md` instructions.
2. Locate the feature's PRD requirements and TDD contracts using the traceability table in §18.
3. Inspect the actual code, migration history, dependency lockfile, and tests. A planned path in this document is not evidence that a component exists.
4. Identify affected invariants and trust boundaries before editing.
5. Implement the smallest coherent change, verify it at the boundary that enforces correctness, and update the associated contracts and documentation.

For a new feature, follow §16. For a schema or dependency upgrade, also follow §14. The checklist in §17 applies before handoff.

## 2. Product and architectural invariants

| ID | Invariant agents must preserve | Enforcement / evidence |
|---|---|---|
| INV-01 | Every learner's collections, quizzes, keys, and attempts are private | Verified identity, owner-scoped RPCs, forced RLS, composite ownership FKs, two-owner tests |
| INV-02 | Study access requires a verified, active account; deleting accounts cannot continue writing | Auth-synchronized profile state, RPC checks, account locking |
| INV-03 | A quiz belongs to exactly one same-owner collection; nonempty collections cannot be deleted | Transactional membership/deletion checks and database FKs |
| INV-04 | Content has 1–100 ordered questions, 2–6 distinct ordered options, and one zero-based correct index per question | Import schema, semantic validation, SQL mutation validation |
| INV-05 | Saved question content is immutable; each attempt pins one version | Version insert-only policy/trigger, version ownership FKs, transactional start |
| INV-06 | The server checks answers and computes scores | Restricted database functions; no client-provided score/key/correctness fields |
| INV-07 | Practice checks reveal feedback only after persistence and permanently lock that choice | Atomic check operation; persisted checked choice wins reconciliation |
| INV-08 | Exam exposes no feedback before completion and allows local answer revision | Separate safe player DTO; `/check` rejected for Exam |
| INV-09 | One attempt produces at most one completed result, including under concurrency and retries | Attempt row lock, persisted submission hash, atomic completion/event |
| INV-10 | Correct/incorrect/unanswered counts sum to total; only correct answers earn one point | SQL constraints and scoring tests; integer counts authoritative |
| INV-11 | History uses the pinned questions, key, title snapshot, and scoring version | Result reads never substitute the current version or rescore old attempts |
| INV-12 | Progress uses completed attempts and the mean of exact attempt percentages | SQL aggregate tests; no rounding before aggregation |
| INV-13 | Deleting a quiz immediately hides its content/history and eventually purges both | Status gates, durable deletion job, independent journal, purge tests |
| INV-14 | Recovery is best-effort within the same tab; unchecked selections are not cloud-synced | Account-scoped `sessionStorage`, authoritative server merge |
| INV-15 | Imported text is untrusted data and never executes or fetches remote content | Restricted Markdown renderer, token-aware parser, no AI call during import |
| INV-16 | Free services, open registration, and seven-day encrypted backups remain pilot constraints | Capacity monitoring and explicit operating decisions; no automatic paid upgrade or account cap |

The MVP excludes built-in AI generation, sharing/public libraries, payments, timers, shuffling, rich media, multiple correct answers, document upload, native apps, offline mode, and guaranteed continuation after closing the app or on another device. Search is P1. Do not add these while implementing an unrelated requirement.

## 3. System shape and trust boundaries

QuizForge is one modular Next.js application. Interactive pages, HTTP endpoints, the signed Auth email hook, and scheduled worker endpoints share a deployment. PostgreSQL is the authoritative transactional system. No separate microservice, generic message broker, ORM, or external analytics platform is required for v1.

```mermaid
flowchart LR
    subgraph Browser[Untrusted browser]
        UI[Pages, editor, player]
        Local[Tab-scoped drafts]
        UI --- Local
    end
    subgraph App[Next.js application]
        Entry[Pages and API handlers]
        Services[Feature application services]
        Repo[Caller-scoped RPC adapters]
        Hook[Signed Auth email hook]
        Jobs[Protected email and maintenance workers]
        Entry --> Services --> Repo
    end
    UI --> Entry
    UI --> Auth[Supabase Auth]
    Entry --> Auth
    Auth --> Hook
    Repo --> RPC[Allowlisted PostgreSQL functions]
    RPC --> DB[(Private application tables and forced RLS)]
    Hook --> Outbox[(Encrypted durable outbox)]
    Cron[Supabase scheduler] --> Jobs
    Jobs --> Outbox
    Jobs --> DB
    Jobs --> SMTP[Nodemailer and Gmail SMTP]
    Jobs --> Journal[Independent encrypted deletion journal]
    Backup[External daily backup workflow] --> DB
    Backup --> Store[Private encrypted backup storage]
```

### 3.1 Responsibility at each boundary

| Boundary | Required behavior |
|---|---|
| Browser → Next.js | Treat IDs, metadata, selections, revisions, and local storage as untrusted; validate envelopes, size, session, origin/CSRF, and allowed operation |
| Next.js → Supabase Auth | Use the installed supported SDK's authoritative identity verification; decoded cookie/session data alone is insufficient |
| Next.js → learner RPC | Preserve the caller's verified JWT. Normal learner operations never run with an admin/service credential |
| Direct caller → learner RPC | Independently enforce ownership, verification, state, validation, and throttles; Next.js is not the only possible caller |
| RPC → private tables | Use constrained function execution, forced RLS, transaction locks, constraints, and safe projections |
| Supabase Auth → hook | Verify signature over raw bytes, timestamp tolerance, action allowlist, and event replay before accepting work |
| Scheduler → workers | Use separate machine authentication, bounded batches, durable leases, and retryable state |
| Database → backup/journal storage | Encrypt before upload; verify durable receipt; exclude inappropriate operational secrets and sessions |

All authenticated content is private and uncached across users. Do not put private reads in static generation, shared Next.js caches, CDNs, or a service-worker cache. Review the selected Next.js release's caching behavior explicitly.

The owner can intentionally see their own answer keys in authoring and completed review. This is private self-study, not an anti-cheating or proctoring system. Player payload restrictions preserve the promised mode behavior.

### 3.2 Technology baseline

| Concern | Engineering baseline |
|---|---|
| Runtime/framework | Supported Node.js LTS, TypeScript in strict mode, Next.js App Router and its compatible React release |
| UI | Semantic HTML, CSS Modules, shared accessible components; client components for interactive editor/player state |
| Identity | Supabase Auth with `@supabase/supabase-js` and `@supabase/ssr` |
| Persistence | Supabase PostgreSQL, SQL migrations, typed RPC adapters; relational records plus JSONB question versions |
| Import | JSON Schema 2020-12, Ajv 2020 validator, `jsonc-parser` scanner/AST, shared pure semantic rules |
| Rendering | `react-markdown` with an explicit allowlist and no raw HTML plugin |
| Player | React reducer/context and tab-scoped `sessionStorage` |
| Email | Nodemailer/Gmail, signed Auth hook, encrypted SQL outbox, scheduled bounded worker |
| Verification | Vitest, real PostgreSQL integration tests, Playwright and accessibility checks |
| Delivery/operations | Git review and CI, Vercel Hobby, Supabase Free, proposed private GitHub Actions backups/journal |

Exact versions and the package manager must be selected and pinned at scaffolding. Commit one lockfile and the runtime/package-manager declarations; CI must use a frozen reproducible install. This guide does not assert current provider availability, plan limits, or SDK APIs. Recheck primary provider documentation before implementation/deployment and record results.

## 4. Repository layout and module ownership

The following is the target layout, not an inventory of implemented code. Add directories when they gain a real responsibility; do not scaffold empty abstractions solely to match this tree.

```text
ARCHITECTURE.md
QuizForge_MVP_PRD.md
QuizForge_MVP_TDD.md
src/
  app/
    (public)/                   # Landing, signup/sign-in, recovery
    (study)/                    # Authenticated page shells and navigation
    auth/                       # Token landing, explicit Continue, callback
    api/v1/                     # Thin learner Route Handlers
    api/internal/               # Signed email hook and machine workers
  components/                   # Feature-neutral accessible UI primitives
  features/
    identity/
    collections/
    import/
    quizzes/
    attempts/
    progress/
    operations/
  lib/
    auth/                       # Browser/SSR client factories and identity checks
    db/                         # Caller client, generated DB types, RPC error map
    validation/                 # Shared envelope/limit primitives
    markdown/                   # One restricted content renderer/policy
    email/                      # Encryption, templates, transport adapter
    observability/              # Redacted logs, request IDs, operational metrics
supabase/
  migrations/                   # Ordered tables, roles, RLS, functions, schedules
  tests/                        # Real-role isolation and transaction tests
  seed.sql                      # Synthetic local data only, if needed
docs/
  quizforge-import.schema.json
  quizforge-import.example.json
  adr/                          # Decision records when a material decision arises
  runbooks/                     # Deployment, mail, deletion, backup, restore
tests/
  fixtures/                     # Synthetic contract and historical-version cases
  e2e/                          # Browser workflows
scripts/                        # Reproducible verification/maintenance helpers
.github/workflows/              # CI and proposed private backup/journal workflows
```

Within a feature, use `contracts/` for browser-safe DTOs, `domain/` for pure rules, `server/` for services and RPC adapters, and `ui/` for feature components where useful. Small features may use files rather than all four directories. Mark privileged modules with the framework's server-only boundary; do not re-export them through a browser-imported barrel.

| Module | Owns | Must not take over |
|---|---|---|
| Identity | Auth flows, verified profile context, account controls and deletion initiation | Password/token generation outside Supabase; general content persistence |
| Collections | Collection metadata, membership rules, emptiness checks | Deleting contained quizzes implicitly |
| Import | Prompt contract, parsing/repairs, validation, draft/preview and canonical external content | Quiz persistence, AI generation, authoritative scoring |
| Quizzes | Metadata/revisions, immutable versions, authoring views, library, deletion initiation | Mutating old versions or historical results |
| Attempts | Safe player reads, start/check/submit, results, recovery reconciliation | Using current quiz content to score a pinned attempt |
| Progress | Completed-history projections, coverage and exact aggregates | Writing scores or treating event counts as learner result truth |
| Operations | Outbox, leases, cleanup, purge orchestration, deletion journal, backup status | Exposing maintenance privileges to learner code |

Quizzes owns persisted collection membership; Collections owns the rule that a collection must be empty to delete. Their shared database transaction enforces both. Operations executes deletion jobs requested through Identity/Quizzes; it does not offer a generic browser-accessible admin API.

### 4.1 Dependency rules

```text
Route Handler / server page → feature application service → feature RPC adapter
                                                          → PostgreSQL function
Client UI → browser-safe contracts + pure domain rules + /api/v1 client
Features → small shared libraries
Shared libraries must not import features or app routes
```

- Handlers translate HTTP into service inputs and service outputs into responses. Business rules do not live only in handlers or React components.
- Server pages call the same services directly; they do not fetch their own HTTP endpoints.
- Cross-feature calls use explicit services/contracts. Do not import another feature's UI or internal repository into domain code.
- Keep validation/canonicalization pure and usable in browser tests. Keep database access, keys, SMTP, and authoritative answer checking server-only.
- A multi-record invariant belongs in one database function/transaction. Several sequential RPC calls from a service are not atomic.
- Use focused adapters, not a generic CRUD repository that bypasses operation-specific authorization or locking.
- Restrict broad `select *` and unbounded reads. Database types describe storage; explicit DTOs describe allowed disclosure.

## 5. API contracts, validation, and disclosure

### 5.1 Learner HTTP API

Use JSON Route Handlers under `/api/v1`. TDD §6 is the full route specification. The route groups are:

| Group | Endpoints / responsibility |
|---|---|
| Identity | `GET /me`, `POST /account/deletion`; SDK handles signup, sign-in/out, resend, recovery |
| Collections | List/create; patch/delete by ID with expected revision |
| Quizzes | List/create; metadata read/patch/delete; owner-only `/editor`; `/versions` creation |
| Attempts | Start under a quiz; safe attempt read; `/check`, `/submit`, `/results`; completed quiz history |
| Progress | `/progress/summary`, `/progress/recent`, collection `/coverage` |
| Deletion | `GET /deletions/{id}` for owned quiz-deletion job metadata |
| Measurement | `POST /activity/import-started` with deduplicated import-session UUID |

An illustrative success envelope is `{ "data": {} }`. Paginated list responses additionally expose `pageInfo.nextCursor`. A successful `204` deletion has no response body. Error envelopes have a stable machine code, safe message, optional field errors, and request ID:

```json
{
  "error": {
    "code": "INVALID_ANSWER_INDEX",
    "message": "Question 3 has 2 options. Its answer index must be 0 or 1.",
    "fieldErrors": [
      { "path": "questions[2].correctAnswerIndex", "message": "Expected 0 or 1." }
    ],
    "requestId": "request-identifier"
  }
}
```

| HTTP status | Meaning |
|---|---|
| `400` | Malformed request envelope |
| `401` | Missing/expired session; retain work and offer reauthentication |
| `403` | Unverified/deleting account or disallowed operation |
| `404` | Unknown, other-owner, or unavailable resource; use the same outward response |
| `409` | Revision, state, locked-answer, idempotency, or unanswered-confirmation conflict |
| `410` | Owned expired attempt |
| `413` | Input exceeds byte limit |
| `422` | Invalid content/schema/semantic rules |
| `429` | Throttled; include `Retry-After` |
| `503` | Transient dependency/service failure |

Use the TDD's named conflict codes, including `EDIT_CONFLICT`, `QUIZ_UPDATED`, `ANSWER_LOCKED`, `NOT_COMPLETED`, `ATTEMPT_ALREADY_COMPLETED`, `UNANSWERED_CONFIRMATION_REQUIRED`, `COLLECTION_NOT_EMPTY`, `DELETION_PENDING`, and `IDEMPOTENCY_CONFLICT`. Map database outcomes centrally without leaking SQL, stack traces, credentials, raw content, or SMTP errors.

### 5.2 Disclosure-specific DTOs

Define separate, positive projections for each disclosure level. Never obtain safety by loading a full answer-bearing object and deleting selected fields in the browser.

| Projection | Permitted content |
|---|---|
| Library/detail summary | Metadata, current version/count, recent attempt summary; no question keys |
| Authoring | Owner-only current question content, keys, explanations, revision/version |
| In-progress player question | Only `id`, `position`, `text`, `options` |
| Practice checked feedback | Question ID, locked choice, correctness, correct index, optional explanation, checked timestamp |
| Completed review | Pinned content and keys, selected choices, explanations, persisted counts/title/mode/date/version |

Unreviewed questions must omit keys, explanations, and correctness-derived fields from HTML, React Server Component serialization, JSON, prefetch responses, logs, and caches. Practice feedback appears only for checked questions; Exam receives none before completion. TypeScript types alone cannot prove this boundary: integration tests must inspect actual serialized data.

### 5.3 Validation layers

1. **Browser:** Immediate schema/semantic feedback and draft preservation. Treat this as usability, never proof of validity.
2. **HTTP/service:** Enforce origin/CSRF, authoritative identity, request size before parsing, envelope shape, field allowlists, and content rules.
3. **Database function:** Derive ownership, validate canonical structure/domain values, authorize the operation, apply atomic throttles and state checks, then write transactionally.
4. **Database constraints/triggers:** Enforce ownership references, uniqueness, allowed states/counts, and version/checked-answer immutability.

Duplicate source keys, source offsets, comments, and repair consent are raw-import concerns. They must be handled before conversion to an object/JSONB; JSONB cannot recover syntax discarded by parsing. Direct RPC input is a canonical-document contract, not a raw import/repair endpoint. Repeat all canonical structural/semantic checks there, and do not claim JSONB validation detects original duplicate source keys.

Reject unknown mutation fields, invalid UUIDs/enums, noninteger indexes, and client-provided ownership/score/state/timestamps. Do not coerce a string or fractional number into a valid answer index. The import validator disables type coercion, default insertion, and silent property removal.

## 6. Data model and database security

### 6.1 Persistence model

```mermaid
erDiagram
    AUTH_USER ||--|| PROFILE : owns
    PROFILE ||--o{ COLLECTION : owns
    COLLECTION ||--o{ QUIZ : contains
    QUIZ ||--|{ QUIZ_VERSION : versions
    QUIZ_VERSION ||--o{ ATTEMPT : pins
    ATTEMPT ||--o{ ATTEMPT_ANSWER : records
    PROFILE ||--o{ ACTIVITY_EVENT : produces
```

All application IDs are UUIDs and all timestamps are server-controlled UTC `timestamptz`. A UUID never establishes authorization. Keep tables in the non-exposed `app_private` schema; expose only reviewed RPC functions through the configured API schema.

| Record | Authoritative fields / rules |
|---|---|
| `profiles` | Auth user ID, `active`/`deleting`, original registration time, trusted nullable verification time; no copied passwords |
| `collections` | Owner, name/description, revision, persistent create key/hash; duplicate names allowed |
| `quizzes` | Owner, one collection, metadata, `active`/`deleting`, current version, revision, create key/hash |
| `quiz_versions` | Quiz/owner, monotonic per-quiz version number, schema version, ordered JSONB questions, count, content hash, creation time; immutable |
| `attempts` | Owner/quiz/pinned version, Practice/Exam, lifecycle status, persistent start key/hash, title snapshot, start/expiry/completion times, submission hash, integer counts, scoring version |
| `attempt_answers` | Attempt/owner/question, nullable selected index, checked time/correctness; one row per question at completion; server-only writes |
| `activity_events` | Allowlisted event/attributes, server occurrence time, owner and deduplicated operation ID; no question/answer content |

Saved questions contain the external fields plus a fresh server-generated question `id` for each new version. IDs stay stable within that version; they are not reusable question-bank IDs. Preserve question and option order. Imported IDs are invalid.

Content hashes cover the schema version and canonical external question content. Exclude generated question IDs, title, topic, difficulty, collection, and other editable metadata. Metadata-only saves increment the quiz revision without creating a content version. An unchanged content save is a version/revision no-op; if its envelope also requests an actual metadata change, apply that separately defined metadata behavior explicitly rather than hiding it in hashing.

At attempt start, pin the version and capture `title_snapshot`. Moving a quiz changes its current collection context, not its historical title/content. Completing an old in-progress attempt still uses the pinned version.

### 6.2 Constraints and indexes

- Composite FKs include `owner_id`: quiz → collection, version → quiz, attempt → quiz/version, answer → attempt. The pinned version must belong to the same quiz and owner.
- A quiz's current version points to its own version. Use a deferred FK for initial quiz/version creation. Normal active quizzes must have a current version; any temporary pointer clearing during purge is limited to the deletion transaction.
- Uniqueness includes `(owner_id, create_key)` for collections/quizzes, `(owner_id, start_key)` for attempts, `(quiz_id, version_number)`, and `(attempt_id, question_id)`.
- Version content cannot be updated. Checked answer choices cannot be rewritten, including by a later submission. Completed outcomes cannot be edited through learner functions.
- Counts are null before completion. On completion, nonnegative integer `correct + incorrect + unanswered = total`, with `total` equal to the pinned question count. Store `scoring_version = 1` for v1.
- Question membership and option bounds inside JSONB require function/trigger validation; a normal relational FK cannot reference an element of a JSONB array.
- Index owned collection/quiz lists, completed recent history, per-quiz history, expiry, due jobs, outbox eligibility, and owner/time event queries as specified in TDD §5.4.
- Default cursor page size is 20, maximum 100. Use the sort timestamp plus UUID as a deterministic tie-breaker; document each endpoint's direction. Validate cursors and retain owner scope independently of their values.
- Summary reads must not fetch full question JSON. Add JSONB indexes, materialized aggregates, or denormalization only when measured queries justify their maintenance cost.

### 6.3 Role and RLS model

| Role/capability | Allowed access |
|---|---|
| Browser `anon` / authenticated caller | Auth functions as configured; only explicitly granted application RPCs; no direct private-table privileges |
| Dedicated learner RPC owner | `NOLOGIN`, not a table owner, no `BYPASSRLS`; only table privileges needed by reviewed learner functions |
| Migration role | Owns tables/schema and creates reviewed grants, policies, functions, triggers |
| Operational credentials | Narrowly scoped email/deletion/backup tasks; never used to implement ordinary learner requests |

Revoke default `PUBLIC` execute on functions and revoke direct application-table access from `anon`/`authenticated`. Apply restrictive default privileges to future objects as well as existing ones. Grant only intended functions/signatures. Do not grant callers membership in the RPC owner role.

Use `SECURITY DEFINER` only where required by the boundary. Such functions are owned by the constrained RPC role, fix `search_path`, schema-qualify objects, and do not execute caller-controlled SQL. Enable and force RLS on owned application tables. Policies require the JWT-derived owner and verified active account, with active-quiz gates on version/attempt-derived reads. Profile policies inspect their own row without recursively querying themselves.

Trusted Auth synchronization alone writes registration/verification state. Neither user metadata nor a profile-edit request can make an account verified. Maintenance functions that bypass learner policies need separate grants and explicit checks; a general-purpose service-role database adapter must not leak into feature services.

Tests must execute as the actual anonymous/authenticated/function roles with realistic JWT claims, not just a migration administrator. Verify denied direct table access and denied RPC calls independently.

## 7. Transactions, concurrency, revisions, and retries

### 7.1 Shared locking protocol

Use one consistent order for all relevant writes:

```text
profile/account gate → affected collections in UUID order → quiz → attempt → answers
```

Normal writes take the shared account gate; account deletion takes it exclusively. Use compatible PostgreSQL row/advisory lock modes that actually implement those semantics and test them with separate connections. Collection creation/moves/deletion take the same collection-level lock where membership can change. Practice check and final submit serialize on the same attempt row.

If an operation discovers related IDs before acquiring locks, revalidate those relationships after locking. A concurrent move can make a previously discovered collection stale. Restart/retry rather than taking locks out of order. Keep SMTP, Auth administration, journal HTTP calls, and other external work outside database transactions.

The function call is the transaction boundary. Version pointer updates, scoring rows/counts, and authoritative activity events commit together. UI success follows the committed outcome, not an optimistic local update.

### 7.2 Canonical hashes and idempotency

Use deterministic serialization and a cryptographic digest for stored request/content hashes. As a guide refinement, use one documented canonical representation with recursively ordered object keys, preserved arrays, and a stable UTF-8 encoding; define handling of absent optional values and blank explanations before implementation. Never trim/rewrite displayed question strings merely to obtain a hash. Browser-computed hashes are hints, not authority.

The TypeScript and SQL implementations must produce the same digest for shared fixtures. A SQL JSONB textual rendering and JavaScript `JSON.stringify` are not assumed interchangeable. Keep hash canonicalization/versioning explicit so upgrades cannot turn identical retries into conflicts.

| Operation | Retry identity | Lifetime / conflict |
|---|---|---|
| Collection/quiz creation | Owner + client UUID key + canonical create hash | Resource lifetime; same key/different payload conflicts |
| Attempt start | Owner + start UUID key + canonical start hash | Attempt lifetime; matching retry returns the pinned original attempt |
| Metadata/version edits and deletion | Owner + operation + resource + key/hash | 24-hour generic retry window; retain relevant deletion-key tombstones at least this long |
| Practice check | Attempt + question + selected choice | Same checked choice returns feedback; changed choice is `ANSWER_LOCKED` |
| Final submit | Attempt ID + canonical full answer hash | Completed-attempt lifetime; changed payload is `ATTEMPT_ALREADY_COMPLETED` |

Include all behavior-affecting request fields in each operation's documented hash, excluding transport-only data. Submission hashes cover ordered question IDs and nullable selections; unanswered confirmation is validated separately and does not change answer identity. Stable event operation IDs deduplicate corresponding activity.

**Replay ordering refinement:** Always enforce identity, ownership, and current availability first. Resolve an existing matching successful request before applying mutable preconditions intended for a new operation, such as the latest quiz version or an edit's old revision. Otherwise a lost-response retry could fail solely because a later edit occurred. Do not replay a resource that has since become unavailable through deletion. Deleted-resource tombstones reject key reuse during retention without returning removed content.

### 7.3 Create/edit a quiz

1. Validate the approved canonical document, account state, idempotency key/hash, collection ownership, and required save metadata.
2. Lock using the shared order. Resolve matching replays; enforce expected revision/base version for a new edit.
3. For creation, atomically insert the quiz, fresh-ID first version, version pointer, and one save event.
4. For content edits, hash validated external content. If unchanged, return the existing version. Otherwise insert the next immutable version and atomically update the current pointer and revision.
5. For metadata changes, update metadata/revision without rewriting content. A stale expected revision returns `EDIT_CONFLICT`; retain local edits and offer reload/copy.
6. Commit before reporting save success. A rollback leaves no orphan version, partial quiz, or authoritative save event.

### 7.4 Attempt lifecycle

```mermaid
stateDiagram-v2
    [*] --> InProgress: Start pins version and title
    InProgress --> InProgress: Practice check persists locked choice
    InProgress --> Completed: Atomic final submission
    InProgress --> Expired: Unfinished operational lifetime elapsed
    Completed --> [*]: Immutable historical result
    Expired --> [*]: Retake creates a new attempt
```

The default unfinished lifetime is 24 hours after start. It is not a timed exam and must not become a countdown feature. Expiry never invalidates completed history or identical completed-submit retries.

**Start:** Verify active owner/quiz; lock and resolve the persistent start key. For a new start, compare the expected current version, returning `QUIZ_UPDATED` if stale. Insert the pinned version, title snapshot, mode, server timestamps/expiry, and one `attempt_started` event. Return safe questions only. Matching start retries return the existing attempt even if the current version subsequently changed; evaluate the existing attempt's own state/availability.

**Practice check:** Verify Practice mode, eligibility, pinned question/index, and lock the attempt. Same previously checked choice returns persisted feedback; a different choice conflicts. Otherwise insert the choice, correctness, and checked timestamp atomically. Reveal feedback only after commit. Exam `/check` is rejected.

**Final submission:**

1. Resolve owner and active quiz, acquire locks, and validate exactly one answer entry for every pinned question. Reject unknown/duplicate/missing/foreign IDs and invalid indexes. Canonicalize into pinned question order.
2. If already completed, return the existing result for the same answer hash or reject a different hash. Do this before applying unfinished-attempt expiry rules.
3. For an unfinished attempt, enforce eligibility/expiry. Practice checked choices must match the persisted lock; return `ANSWER_LOCKED` on mismatch.
4. If any choices are null and `confirmUnanswered` is false, return `UNANSWERED_CONFIRMATION_REQUIRED` with the count and leave the attempt unfinished.
5. Evaluate all selected choices against the pinned key, including selected-but-unchecked Practice answers. Persist final rows including explicit unanswered entries without altering checked choices.
6. Persist counts, completion time, submission hash, `scoring_version = 1`, completed status, and exactly one completion event in the same transaction.
7. Commit and return the persisted result. A failed transaction leaves no partial completion; an unknown network outcome is resolved by an identical retry or an authoritative read.

For the check/submit race: if check commits first, submit honors its lock; if submit commits first, check cannot mutate the result. For concurrent identical submits, both callers resolve to one result. For concurrent differing submits, only the first committed result succeeds.

### 7.5 Scoring and historical integrity

`scorePercent = 100 × correctCount / totalCount`. Incorrect and unanswered choices earn zero; no negative marking. Calculate from integer counts at full precision and display at most one decimal, removing `.0`. Use noninteger division in SQL.

The pinned version supplies the historical question order/key/explanations; persisted counts and scoring version supply the outcome. Do not silently recalculate completed history when answer keys, rendering, or scoring code change. Future scoring changes need a versioned policy for new attempts and an explicit decision for any historical correction.

## 8. Import, authoring, and content rendering

### 8.1 External contract and limits

The existing JSON Schema defines `schemaVersion: 1` and required `questions`. Each question has `text`, `options`, integer `correctAnswerIndex`, and optional `explanation`. Optional top-level fields are `title`, `topic`, and `difficulty` (`easy`, `medium`, `hard`, `mixed`). Unknown fields are invalid at every defined level. A title and collection are mandatory when saving, even when no title was imported.

Index `0` means the first option and index `1` the second. Never infer one-based indexes, silently subtract one, or guess a missing answer. Display A/B/C labels through an explicit zero-based mapping.

| Limit | Baseline |
|---|---|
| Questions / options | 1–100 / 2–6 per question |
| Question text / explanation | 10,000 Unicode code points each; explanation optional |
| Option text | 2,000 code points |
| Title / topic | 160 / 200 code points |
| Collection name / description | 120 / 2,000 code points |
| Raw import / canonical question content | 2 MiB UTF-8 each |
| Collection/quiz save envelope | 3 MiB before parsing |
| Parsing nesting / displayed issues | Maximum depth 12 / first 50 with total count |

Enforce nonblank required text and nonblank supplied title/topic. Blank explanations mean no explanation. Count code points rather than UTF-16 code units; byte and per-field limits both apply. Preserve Unicode/Bangla, line breaks, code indentation, question order, and option order.

Compare option distinctness by NFC-normalizing and trimming outer whitespace for comparison only, case-sensitively. Keep displayed wording unchanged. Reject duplicate JSON object keys before ordinary parsing discards them.

### 8.2 Import pipeline

```text
bounded raw source → wrapper/token scan → strict parse or allowlisted repair
                   → strict reparse + duplicate-key check
                   → schema validation → semantic validation
                   → canonical save request → server validation → SQL transaction
                   → Practice attempt for the saved version
```

1. Keep the original source until save/discard and track source offsets for useful errors.
2. Accept a leading BOM, surrounding whitespace, and a single complete outer fence with empty or `json` language. Do not remove fences inside strings.
3. Try strict parsing. On failure, allow only removal of trailing commas and JavaScript line/block comments outside strings, using scanner/AST tokens.
4. Apply allowlisted repairs in Create Quiz and report successful repairs. Residual parsing errors block save and Practice. The saved-quiz editor requires acceptance when replacing content from repaired JSON.
5. Validate structure and semantics; present stable paths such as `questions[2].correctAnswerIndex`, useful question numbers, and bounded issue output.
6. Save the validated document to the selected collection and revalidate it on the server and in the canonical SQL mutation contract.
7. Open Practice for the saved version. Preserve the draft and retry key through save and start failures. Once save succeeds, use the saved quiz ID to retry starting Practice. For guests, save and start within the same browser-storage transaction.

Do not repair truncation, missing brackets/fields/options/answers, invalid indexes, mixed schemas, single-quoted strings, or unquoted names. Never use `eval`, an AI service, or unrestricted regex replacement over source strings.

Keep temporary editor identity separate from persisted question IDs. When an option is removed or reordered, deliberately update its answer mapping; if the chosen option is removed, require the learner to choose a replacement. Never silently make another option correct.

Prompt controls, copyable prompt text, schema, example, validator, and fixtures form one contract. Change them together. Explain that validation establishes usable structure, not factual correctness of imported AI answers.

### 8.3 One rendering policy

Saved-quiz editor preview, player, and completed review use the same restricted renderer. Allow paragraphs/line breaks, emphasis/strong, ordered/unordered lists, inline code, and fenced code as text. Disable raw HTML, images/media, active links, remote fetching, math plugins, arbitrary components, and executable code. Links render as readable text; harmless unsupported notation remains readable.

Do not use `dangerouslySetInnerHTML`. A syntax highlighter or Markdown plugin requires review against the same policy. Missing explanations show “No explanation provided.” Add rendering tests for script/HTML attempts, remote image/link syntax, escaped text, Bangla, and fenced code; verify no unexpected network request occurs.

## 9. Identity, sessions, and authentication email

### 9.1 Account/session rules

Supabase owns credentials, verification/recovery tokens, and token validation. An idempotent Auth trigger initializes profiles and mirrors original registration/verification timestamps. If initialization failed, a trusted repair path uses Auth's original timestamps on the next verified login; it must not invent a new cohort date or trust user metadata.

Use supported SSR clients/cookie refresh for the pinned SDK/framework releases. Validate identity on protected server entry points and again through the RPC's JWT context. A middleware/layout redirect is not sufficient authorization. Use Secure, correctly scoped SameSite cookies compatible with that SDK; do not assume all SDK session cookies can be HttpOnly.

Allow only configured origins and approved relative redirect paths. Recovery responses are generic regardless of address existence. Token landing pages present an explicit Continue action before consuming the token, use `Referrer-Policy: no-referrer`, have no third-party scripts, and redact token-bearing URL queries from logs. Expired/reused tokens lead to a fresh-link path.

Protect browser mutations with same-origin checks and CSRF protection appropriate to the selected session integration. Sign-out/account change clears drafts, player state, and private client caches across reachable tabs. Account deletion additionally requires recent reauthentication and explicit destructive confirmation; define the acceptable proof/window during Identity implementation and verify it server-side.

### 9.2 Queued email flow

```mermaid
sequenceDiagram
    participant A as Supabase Auth
    participant H as Signed hook
    participant Q as Encrypted outbox
    participant W as Scheduled worker
    participant G as Gmail SMTP
    A->>H: Signed account-action event
    H->>H: Verify raw signature, timestamp, action, replay
    H->>Q: Commit encrypted payload and event digest
    Q-->>H: Durable enqueue
    H-->>A: Success
    W->>Q: Claim eligible jobs with leases
    W->>A: Verify committed user/action eligibility
    W->>G: Await Nodemailer send
    G-->>W: SMTP acceptance
    W->>Q: Mark sent and erase token-bearing payload
```

The hook is `POST /api/internal/auth-email`. It only accepts the provider's supported signup/resend-confirmation/recovery actions. Map actual provider action identifiers to this allowlist during implementation. Never expose a general recipient/body mail API.

Verify raw-body signatures before trusting parsed instructions. Use provider event ID plus payload digest for replay: same ID/same payload is a no-op; same ID/different payload fails. Encrypt recipient and token-bearing message with authenticated encryption and a key ID. Construct callbacks using configured origins and Supabase's token hash; escape interpolated content. The outbox has no FK to `auth.users`, because its hook may run before the surrounding Auth transaction is committed.

Return hook success only after durable enqueue. Do not wait for SMTP in the hook, rely on process-memory queues, or launch an unawaited send after returning. A worker must distinguish an Auth row not yet visible from a permanently cancelled/obsolete job; retry within the token deadline rather than prematurely sending or dropping it.

Baseline worker settings from TDD §3.2:

- Supabase scheduled invocation every minute when eligible work exists.
- Maximum batch 10, at most two concurrent sends, 10-second send deadline, two-minute lease.
- At most three send attempts; retry delays one minute then five minutes.
- Proposed confirmation/recovery lifetime one hour; do not send with less than five minutes left.
- Reduce batch size to fit the actual function runtime budget and leave room to persist outcomes.

Claim jobs atomically with lease ownership/expiry. A worker can finalize only the lease it owns. Reclaim expired leases safely, skip already terminal jobs, cancel obsolete actions/deleting accounts, and bound backlog growth. Erase recipient/token payload immediately on success, expiry, or cancellation. Retain content-free metadata for seven days.

SMTP acceptance means `sent`, not inbox delivery. A crash between SMTP acceptance and database acknowledgement can cause duplicates. Reuse the same message ID/token and rely on Supabase's single-use verification; do not promise exactly-once delivery.

Nodemailer/Gmail is confirmed. The baseline is a dedicated Gmail account using TLS on port 465 and an App Password where supported; otherwise configure OAuth2. Ordinary account passwords do not belong in application configuration. Keep sending behind a small transport adapter so a future approved provider change does not change ownership or token authority.

## 10. Browser state, refresh recovery, and accessible UX

### 10.1 State ownership

| State | Authority / storage |
|---|---|
| Saved quizzes/versions, checked choices, completed results | PostgreSQL |
| Unchecked selections, current question, editor changes | Local React state, optionally mirrored to tab `sessionStorage` |
| Pending submission | Frozen local payload until its server outcome is known |
| Account/session credentials | Supabase SDK session mechanism; never copied into recovery envelopes |

Practice question state is `unanswered`, `selected_unchecked`, or `checked_locked`. Selection alone reveals nothing. During a pending check, prevent conflicting local actions for that question, but establish the permanent lock only from the committed/reconciled server state. Exam choices remain editable until final submission begins.

An account-scoped recovery envelope contains storage schema version, attempt ID, pinned version ID, selections, current position, update time, and any pending submission payload. Use a separate bounded import/editor envelope with original source and accepted repair state. Do not persist fetched answer keys, checked feedback keys/explanations, passwords, auth tokens, or operational secrets into these envelopes. Imported authoring source naturally contains the learner's own key; treat that draft as private content and never extract it into a reusable player key cache.

### 10.2 Refresh/retry reconciliation

1. Verify the current account and validate the stored envelope version/shape/bounds.
2. Fetch the attempt from the server before trusting its local lifecycle or locks.
3. If completed, show persisted results and clear stale attempt recovery state.
4. If still eligible, require matching pinned version IDs. Merge local unchecked selections with persisted checked choices, with server locks winning.
5. Discard incompatible/malformed/account-mismatched recovery state. For expiry or deletion, explain the appropriate next action and retain only unrelated eligible drafts.

Storage can be unavailable or full. Catch errors, continue in memory, and state that refresh recovery is unavailable. Do not add cloud autosave, a cross-device resume UI, or an offline service worker as an incidental fix.

On connectivity loss, retain unchecked choices and allow local navigation; check/save/submit require retry. Freeze a pending submission so a timeout cannot lead the learner to change and resend an already committed action. After session expiry, use same-origin reauthentication, then resolve/retry the same intended action. A different signed-in account must not inherit the previous account's draft.

Broadcast sign-out/account-deletion invalidation to other tabs through an appropriate same-origin mechanism. Two tabs using the same attempt reconcile server state instead of overwriting it; normally each new start has its own attempt/key. Clear drafts after explicit discard, sign-out, account deletion, or confirmed completion as applicable.

### 10.3 UI and accessibility rules

Use server-rendered authenticated shells and client islands for editing/player interactions. Keep the shared player shell/navigation independent from the Practice feedback policy and Exam policy. Do not infer mode from cosmetic labels.

Maintain English UI with Unicode content support. Use semantic radio groups, associated labels, visible keyboard focus, logical focus after errors/navigation, and accessible feedback announcements. Answer status and results use text/icons as well as color. Charts/trends include readable values; one attempt never creates a fabricated trend. Confirm destructive actions and warn about unanswered submission and unsaved navigation where supported.

Target WCAG 2.2 AA in the core workflows and responsive layouts from narrow mobile to desktop. Test keyboard use and representative assistive technology alongside automated checks. Treat provider/bot-challenge failures as accessible retry states, not dead ends.

## 11. Progress and product measurement

### 11.1 Learner-facing projections

Use indexed SQL over canonical completed attempts. No aggregate table or event-sourced result reconstruction is needed initially. Where related counts must agree, compute them in one consistent database snapshot.

| Value | Exact meaning |
|---|---|
| Saved quiz count | Current active owned quizzes |
| Collection count | Current owned collections |
| Completed attempts | Completed attempts attached to active owned quizzes, including retakes |
| Average attempt score | `AVG(100.0 * correct_count / total_count)` over those completed attempts |
| Recent attempts | Completed attempts ordered by server completion time and UUID |
| Per-quiz history/trend | Completed attempts across that quiz's modes and versions, labeled accordingly |
| Collection coverage | `100 × current quizzes with at least one completed attempt / current quiz count` |

Regression fixtures must establish:

- Two correct, one incorrect, two unanswered out of five gives 40%.
- Attempts of 1/1 and 1/9 average to 55.6% displayed, rather than pooled 20%.
- No completed attempts gives a null average/empty state; an empty collection gives null coverage. A nonempty never-attempted collection has 0% coverage.
- Moving a quiz moves its coverage/history context; editing content does not reset coverage.
- Deleting a quiz immediately removes its results from learner-facing aggregates/history, even while physical purge is pending.

Do not treat “average attempt score” as verified subject mastery. Format dates in the learner's browser timezone; retain UTC values in storage and APIs.

### 11.2 Minimal first-party analytics

Record allowlisted `import_started`, `quiz_saved`, `attempt_started`, and `attempt_completed` events plus trusted registration/verification timestamps. Save/start/complete events are generated with their authoritative transaction and deduplicated by operation ID. The browser cannot report a successful completion or choose its timestamp.

The client import-session UUID is account-scoped and rotates after 30 minutes of inactivity. Import-start is best-effort; document missing-client-event bias. Attribute only approved pseudonymous references, timestamps, mode, and schema/error codes where needed. Never record pasted content, questions, answers, keys, email bodies, passwords, or tokens. Do not add session replay or third-party content analytics.

Pilot reports use `Asia/Dhaka` weeks, Monday–Sunday, and TDD §9.2 cohort definitions: weekly active completers; save plus first completion within seven days for activation; same-session import completion; matched attempt starts/completions; return in days 22–28; second attempt within 14 days for repeat practice. Use only matured observation windows and explain deletions/90-day retention. Learner aggregates and retained content-free product events can differ after quiz deletion; account deletion removes its events.

## 12. Background jobs, deletion, and operational limits

### 12.1 Operational persistence

| Table | Responsibility |
|---|---|
| `request_deduplication` | Short-lived edit/delete request hashes, safe outcomes/resource references |
| `rate_limit_buckets` | Atomic subject/action counters; anonymous identifiers stored as keyed hashes |
| `email_outbox` | Encrypted message, event digest, eligibility, retry state, expiry and lease |
| `maintenance_jobs` | Retryable account/quiz purge and other bounded maintenance |
| `deletion_ledger` | Minimal UUID tombstones, stable deletion request IDs, journal confirmation |
| `operational_status` | Heartbeats, successful backup receipt/time, failures and capacity observations |

Email and maintenance workers are separate protected routes at `/api/internal/jobs/email` and `/api/internal/jobs/maintenance`. Browser sessions are never a fallback for worker authentication. Use action-specific credentials where practical and review the operational role's grants. Job state lives in PostgreSQL; retries and overlapping invocations must be safe.

Choose explicit job states/transitions in migrations and contracts; do not let a stale worker overwrite a terminal outcome or another worker's lease. Bound runtime/batches, persist progress, and retry external failures with backoff. A schedule being invoked is not proof of successful work; monitor completion/oldest eligible work.

### 12.2 Quiz and collection deletion

1. Confirm the consequences, including associated history loss; require revision and retry key.
2. Under the shared lock protocol, mark the quiz `deleting` and atomically create the tombstone/job. Return `202` with the owned deletion request ID.
3. Gate all quiz/version/attempt/progress reads and writes on active quiz status immediately. Existing in-flight operations either commit before the mark or observe unavailability; none recreate the quiz.
4. Persist the minimal intent in the independent encrypted journal and verify its durable receipt.
5. Purge answers/attempts, clear the version pointer safely, then remove versions and quiz in the purge transaction. Preserve only allowed job/tombstone metadata for its retention.
6. Report pending versus complete accurately. Identical delete retries return the existing job without exposing content.

Collection deletion locks the same collection gate used by quiz creation/moves, checks emptiness in that transaction, and remains protected by an FK restriction. A quiz awaiting physical purge still blocks collection removal with `DELETION_PENDING`; active contained quizzes yield `COLLECTION_NOT_EMPTY`. Do not cascade-delete a collection's quizzes as a shortcut.

### 12.3 Account deletion saga

Recent reauthentication and explicit confirmation precede deletion. Acquire the exclusive account gate, mark the profile `deleting`, deny study access/new writes immediately, sign out the client, and cancel unsent mail. Persist the independent tombstone, purge live workspace/events/operational payloads, and delete the Auth identity through the administrative API.

This is a durable multi-step job, not one transaction across PostgreSQL, GitHub/journal storage, and Supabase Auth. If an external step fails, retain enough non-content job state to retry idempotently while access remains blocked. Completion means journal receipt, live-data removal, and Auth identity removal all succeeded. Do not accidentally cascade away the job needed to finish an Auth deletion. Document FK/purge ordering and test failure after each step.

Target purge completion within 24 hours; alert on persistent failures. Explain that earlier encrypted backups may contain content until seven-day expiry and provider-controlled logs have their own retention. Restores must replay the independent deletion journal before content becomes accessible.

### 12.4 Baseline retention

| Data | Retention / trigger |
|---|---|
| Saved quizzes, immutable versions, completed attempts | Until applicable quiz/account deletion; never purge completed history as routine capacity cleanup |
| Unfinished attempt | Expires 24 hours after start |
| Expired incomplete attempt and checked answers | Purge seven days after expiry |
| Generic edit/delete request deduplication | 24-hour retry window; corresponding key tombstones at least that long |
| Resource create/start keys | Resource lifetime, plus relevant deletion-key protection during tombstone retention |
| Rate buckets | Expire within 48 hours |
| Email recipient/token payload | Erase on send, expiry, cancellation; never retain as sent-message content |
| Content-free email metadata | Seven days |
| Product activity events | 90 days; remove for account deletion |
| Application logs | Seven days where configurable; document provider differences |
| Encrypted daily backups | Seven days |
| Independent deletion journal/tombstones | 14 days |

Specify cleanup cadence and residual maintenance-job/status retention in the runbook before launch; the TDD does not define every operational metadata lifetime. Cleanup must honor both security/privacy retention and retry guarantees. Old immutable versions are not casual cleanup candidates: referenced versions must survive, and any new unreferenced-version policy requires a reviewed lifecycle decision.

### 12.5 Abuse and capacity controls

Enforce learner RPC throttles with atomic database-backed counters, not per-process memory. Starting TDD values are 20 quiz/version writes, 10 starts, 120 checks, 20 submissions, and 300 reads per user per minute. Known identical completed-submit retries may return without rescoring. Auth has configured provider controls plus a 60-second resend cooldown and accessible bot protection; address/IP controls must account for shared networks.

The proposed Gmail budget starts at 400 messages per rolling 24 hours with a warning at 300, subject to verifying actual provider/account limits. This is a sending budget, not an account quota. Bound queued work and provide retry guidance if email capacity is exhausted.

Monitor database/transfer/storage/runner/mail use; alert at 70%, 85%, and 95% of the applicable allowance. First optimize bounded reads, indexes, response size, and permitted operational cleanup. Never silently introduce a registration cap, purchase a plan, shorten backup retention, or remove learners' saved history to solve capacity pressure.

## 13. Backups, restoration, and operational visibility

### 13.1 Backup contract

Daily encrypted exports and seven-day retention are confirmed. The baseline mechanism is a private GitHub Actions workflow at 04:17 `Asia/Dhaka` (22:17 UTC the previous date), with manual release/incident execution and zero-spend configuration. Private encrypted artifacts must be stored separately from the live Supabase database. Verify the full seven-day set plus journal and CI use fit the actual free allowance with headroom.

Use a pinned, supported PostgreSQL/Supabase export process and a consistent application-data snapshot. The restore set must include:

- Application schema, data, migrations, roles/grants, RLS, constraints, triggers, and functions.
- Auth user/identity objects needed to preserve original user IDs and account linkage, selected using a tested version-specific runbook.
- A manifest containing snapshot time, commit, migration/tool versions, included/excluded objects, counts, and hashes.

Exclude live sessions/refresh tokens, token-bearing mail jobs, ephemeral rate buckets, and expired draft attempts. Preserve dependent data consistently for anything retained. External secrets, schedules, hooks, and provider settings are recreated from reviewed configuration, not blindly restored from managed-system internals.

Compress and encrypt with an established tool such as `age` using the owner's public recipient key. The export runner does not need the private decryption key. Verify nonempty export, complete manifest, encryption, upload receipt, and retention before recording success; remove temporary plaintext from the ephemeral runner. Never commit dumps or tombstones to Git or publish unencrypted/public artifacts.

The independent encrypted deletion journal uses stable request IDs and minimal account/quiz UUIDs. The proposed GitHub workflow dispatch must yield a verifiable artifact receipt, not merely a successful dispatch response. Retain it for 14 days independently of snapshots; journal failure keeps purge pending and visible.

### 13.2 Restore procedure

1. Enter maintenance mode; disable outgoing mail and scheduled mutation workers.
2. Retrieve/decrypt a verified backup in a controlled environment and inspect the manifest/compatibility.
3. Restore into a clean compatible target using the tested object/role/Auth ordering. Do not blindly overwrite Supabase-managed ownership.
4. Apply the latest independent deletion journal. If its completeness cannot be verified, keep restored learner data inaccessible.
5. Recreate secrets, origins, hooks, and schedules. Invalidate sessions; never replay old token-bearing email.
6. Verify integrity, owner isolation/RLS, Auth linkage, representative scores/history, sign-in, and fresh recovery.
7. Switch traffic, enable jobs, take a new verified backup, and report the actual recovery cutoff.

Perform a full restore drill before open registration and monthly during the pilot. The target recovery point is the latest successful daily snapshot, ordinarily about 24 hours, with restoration within one working day when the owner is available; neither is an SLA. A stored archive alone is not a proven backup.

### 13.3 Logs, alerts, and targets

Log request ID, route/action, duration, safe outcome code, deployment version, and necessary pseudonymous references. Redact private content, choices/keys, tokens, cookies, raw request bodies, email addresses/bodies, credentials, and token-bearing URL queries. Audit the logger/error reporter's automatic capture settings.

Track save/submit failures, conflicts, rejected cross-owner calls, mail backlog age/retries, maintenance failures, latest successful backup, and actual capacity. Alert on repeated job failure, mail older than five minutes, and last successful backup older than 26 hours. Choose the operator notification destination at deployment and test it.

Engineering acceptance targets under the TDD's controlled workload are p95 ≤1 second for library/progress/check, p95 ≤2 seconds for submit, below 1% unexpected server errors, and zero scoring/isolation/data-loss defects. Aim for usable ≤1-second validation of a 100-question import on a representative phone; use a Web Worker only if measurements justify it. Typical SMTP acceptance should be within two minutes; inbox delivery is measured separately.

## 14. Environments, configuration, releases, and upgrades

### 14.1 Isolation and configuration

Development uses a local Next.js app and an isolated hosted Supabase project, per the owner's Docker-free decision in [ADR 0001](./adr/0001-hosted-development.md). Auth administrative fixtures and generated test links avoid outbound email. Real delivered-email verification remains separate. Preview/CI uses protected credentials for that isolated development project; never fall back to production credentials/data. Production remains the personal/non-commercial pilot with Vercel Hobby and Supabase Free; no automatic paid resources.

Singapore co-location (`ap-southeast-1` / `sin1`) is the proposed baseline, subject to checking availability and measured Bangladesh latency. Record the actual region, provider eligibility/limits, exact supported versions, and verification date during deployment. Do not copy dated quota figures into runtime admission rules.

Define validated environment configuration once, fail fast when required settings are absent, and expose only an explicit browser-safe subset. Proposed names below are a naming guide, not existing variables:

| Configuration | Proposed name / location | Exposure |
|---|---|---|
| Supabase project URL/key | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser-safe; still depends on database authorization |
| App/callback origin policy | `APP_ORIGIN`, reviewed relative path allowlist | Server-authoritative configuration |
| Operational Supabase credential | `SUPABASE_ADMIN_KEY` or equivalent pinned-SDK credential | Restricted server operations only |
| Auth hook signature | `AUTH_EMAIL_HOOK_SECRET` | Hook verifier and Auth configuration |
| SMTP credentials | `SMTP_USER`, `SMTP_APP_PASSWORD` or OAuth configuration | Email worker only |
| Outbox encryption | `OUTBOX_ENCRYPTION_KEY`, `OUTBOX_KEY_ID` | Email enqueue/worker only |
| Worker authentication | `EMAIL_WORKER_SECRET`, `MAINTENANCE_WORKER_SECRET` | Matching route and scheduler/Vault only |
| Backup connection/public recipient | Workflow secret and public encryption recipient | Backup runner only; private key held separately by owner |
| Journal access/encryption | Restricted repository/workflow credential and public recipient | Maintenance/journal workflow only |

Keep a placeholder-only `.env.example` when scaffolding. Never put service credentials behind `NEXT_PUBLIC_`, commit real secrets, log configuration objects, or share production credentials with test deployments. Use separate outbox and backup encryption keys. Record rotation, revocation, key IDs, recovery, callback allowlists, and Vault reconstruction in runbooks. A rotation must account for pending jobs encrypted with an older key.

### 14.2 CI and migration sequence

At scaffolding, define reproducible commands for lint, TypeScript checks, production build, unit/contract tests, database reset/migration tests, database integration/concurrency tests, and browser journeys. Record actual invocations in the developer README/CI. Executable commands and CI now exist; see README and PROGRESS for actual local evidence and pending remote CI/provider gates.

For a release that changes persistence or contracts:

1. Test the proposed application against a fresh database and a realistic existing-schema upgrade fixture. Review changed grants, default privileges, RLS, triggers, and exposed RPC signatures.
2. Obtain a successful encrypted pre-release backup before migrations that alter stored data/contracts.
3. Apply additive/backward-compatible schema and RPC changes. Support the previous application and in-flight requests during rollout.
4. Deploy the compatible application, then smoke-test authentication/recovery, import, both modes, results, isolation, and workers with designated test accounts.
5. Monitor outcomes and perform bounded resumable backfills where necessary. Remove old fields/functions only after consumers and retry windows no longer need them.
6. Roll back application code only to a schema-compatible build. Prefer forward database fixes; restoring a backup is an incident procedure that can discard newer work.

Create a new ordered migration for every applied-schema change. Do not rewrite migrations already shared/applied. Review SQL function overloads/signature changes so old callable functions do not retain unexpected grants. Keep data-transforming backfills idempotent, bounded, observable, and safe to resume.

### 14.3 Dependency and framework upgrades

1. Inspect current manifests/lockfile and primary upstream migration/security notes; check runtime/provider compatibility rather than assuming this document's date establishes support.
2. Identify affected boundaries: Next.js SSR/cache/session behavior, Supabase JWT/RPC/Auth hook behavior, validator schema support, parser repair tokens, renderer/network behavior, SMTP deadlines, or database extension/export compatibility.
3. Update the minimal coherent dependency set and lockfile. Recheck exact APIs and generated database types; do not copy old middleware or hook examples blindly.
4. Run the relevant contract/security tests plus typecheck/build. For an auth/cache/renderer upgrade, include disclosure/isolation/browser checks; for PostgreSQL/Auth/export upgrades, include migration and restore compatibility.
5. Update recorded versions, runbooks, and any architectural deviation. Explain migration/rollback requirements and remaining deployment gates.

Changing dependencies is not permission to alter imported schema, historical scoring, private-data caching, or user-visible behavior. Introduce an explicit schema/scoring/storage/DTO version when the relevant contract actually changes.

## 15. Verification strategy

Tests should prove invariants at the layer that enforces them. Browser mocks do not prove SQL isolation, and a successful production build does not prove correct scoring. Add focused regression evidence for changed behavior rather than tests that merely repeat an implementation.

| Layer | Required evidence |
|---|---|
| Pure logic / contracts | Example/schema alignment; index/count/byte/code-point boundaries; normalized duplicates; strict repair allowlist; duplicate keys; canonical hash fixtures; exact score/aggregate display |
| PostgreSQL integration | Real roles/JWT ownership, revoked table access, direct RPC validation/throttles, version immutability, pointer/ownership FKs, state/count constraints |
| Concurrent database connections | Identical/differing submits, check-vs-submit, save revision conflict, create/move-vs-collection delete, start/submit-vs-quiz delete, writes-vs-account delete, overlapping worker leases |
| Server/API | Status/error envelopes, payload limits, origin/CSRF checks, caller JWT forwarding, safe DTO projections, unavailable-resource equivalence, no-store headers |
| Browser journeys | Signup/verification/recovery; import/repair/preview/save; edit/move; Practice; Exam; retry/results/progress; deletion; refresh/session expiry/account switching |
| Security/rendering | No early key/explanation in HTML/RSC/JSON; no remote fetch or executable Markdown; no secret/content logging; forged/replayed hook rejection |
| Worker/integration faults | Enqueue failure; uncommitted Auth visibility; lease expiry; SMTP accepted then crash; obsolete/expired tokens; journal dispatch/receipt failure; partial account purge/Auth failure |
| Accessibility/layout | Keyboard-only journey, labels/focus/announcements, non-color statuses, readable graphs, Android/iOS and supported desktop browsers |
| Operations | Encrypted-only backup, retention, failure heartbeat, independent tombstone replay, complete restore with Auth linkage/RLS/results |

Keep synthetic fixtures for 1/100/101 questions, 2/6/7 options, every valid zero-based index, fractional/negative/string indexes, unknown/missing fields, null answers, Unicode/Bangla/combining characters, duplicate normalized options, duplicate source keys, 2 MiB boundaries, excessive nesting, and malicious markup.

Use property-based checks for count sums, bounded percentages/indexes, and repairs preserving string contents where useful. Simulate a response lost after commit and a transaction failure before commit. Ensure completed retry evidence extends beyond the 24-hour unfinished lifetime.

Before launch, run the TDD workload: 100 synthetic accounts, up to 20 quizzes/account, average 20 questions, two versions, ten completed attempts/quiz, plus maximum-boundary fixtures; then 10 concurrent mixed learners for at least 15 minutes. Record p50/p95/error/capacity/cold-start measurements and actual backup size, ideally including Bangladesh-representative networking. These are test targets, not per-user limits or guarantees.

Keep restore and live-provider checks distinct from local tests. Record exactly what was run and what still requires credentials/deployment. Never claim a document, mock, or schema check proves a working application.

## 16. Workflow for coding agents

### 16.1 Before implementation

1. Establish the requested behavior and applicable PRD requirement IDs; identify whether it is MVP work, a fix, or a later product feature.
2. Inspect the actual implementation and find the owning feature, service, RPC, policies, tests, and runbook. Preserve unrelated user changes.
3. List affected invariants from §2 and mutable/retry/concurrency states. Determine what remains authoritative on the server and what can be local.
4. Check for schema, DTO, import-format, hash, scoring, or storage-envelope compatibility implications.
5. Proceed with routine implementation choices that preserve contracts. Resolve a genuinely missing requirement or conflicting product decision with the owner; do not ask for permission for every reversible engineering choice.

### 16.2 Change impact matrix

| Change | Required companion work |
|---|---|
| New learner operation | Route/service contract, explicit DTO, owner/state validation, restricted RPC/grants/RLS as needed, error/throttle/retry semantics, focused integration evidence |
| New table/relationship | Forward migration, composite owner constraints, forced RLS/policies/grants, indexes, deletion/retention/export/restore treatment, real-role tests |
| Import field/format | Explicit schema version strategy, schema/example/prompt/parser/semantic/SQL updates, editor/rendering handling, old-version compatibility, positive/negative fixtures |
| New player interaction | Mode policy, local reducer/recovery behavior, server eligibility if authoritative, disclosure/concurrency checks, keyboard/mobile behavior |
| Scoring or attempt change | Scoring-version policy, persisted historical behavior, atomic transaction/hash/retry changes, count and race regressions, progress implications |
| New progress metric | Exact denominator/window/null behavior, SQL projection/indexes, move/delete semantics, readable values and representative fixture |
| New scheduled job/integration | Separate authentication, durable state/lease, bounded runtime/retries, idempotency, secret inventory, retention, monitoring, local/test isolation and runbook |
| Deletion lifecycle change | Immediate access gates, lock/FK ordering, journal durability, purge/Auth failure recovery, retry key retention, privacy wording and restore replay |
| Dependency/config upgrade | Pinned versions/lockfile, primary release guidance, affected boundary tests, deployment compatibility and rollback notes |

Do not add queues, global state libraries, ORMs, microservices, public APIs, analytics vendors, or paid services merely because they may be useful later. Introduce a dependency or abstraction for a present requirement, explain its cost, and preserve the established boundaries.

### 16.3 Decision records and documentation maintenance

Use a short record under `docs/adr/NNNN-description.md` when changing a material engineering baseline or choosing between consequential alternatives. Include status/date, requirement/TDD references, context, decision, alternatives/tradeoffs, security/data impact, migration/rollback, and verification. A local refactor that preserves contracts does not need an ADR.

Changes to confirmed product behavior need an explicit product decision. Changes to engineering defaults need ordinary review and documentation when material. Proposed defaults may be refined without repeatedly seeking owner approval when behavior, privacy, cost constraints, and durability remain intact.

Update this guide when a boundary, module ownership, invariant, or change workflow changes. Update the TDD/schema/runbook that owns detailed contracts rather than letting duplicate descriptions drift. Record unresolved deployment choices as gates, not invented credentials, version numbers, benchmark results, or completed setup.

### 16.4 Handoff

Report what behavior changed and why, affected files/contracts, relevant checks with actual results, migration/deployment steps, and any unresolved limitations. Distinguish implemented code from a proposal and local verification from deployed/provider evidence. Do not silently declare success while required checks are failing or unavailable.

## 17. Implementation milestones and review checklist

| Milestone | Scope | Exit evidence |
|---|---|---|
| M0 Foundation | Framework/runtime pinning, local Supabase, migrations/roles/RLS, CI, import contract | Reproducible build and deny-by-default isolation tests |
| M1 Workspace | Identity/email hook/outbox, recovery, account controls, collections | Real designated-recipient verification/recovery and collection journeys |
| M2 Creation | Strict import/repairs, preview/editor, canonical version save, library | Valid/invalid import-to-library journeys and edit/version tests |
| M3 Attempts | Safe player, transactional checks/submit, retries, same-tab recovery | Both modes, concurrency, disclosure, and network-outcome tests |
| M4 History/progress | Pinned review, exact aggregates, movement/deletion lifecycle | Historical accuracy and move/delete/coverage evidence |
| M5 Readiness | Capacity/accessibility, workers/alerts, encrypted backups and journal | TDD launch checklist and full restore drill within free constraints |

Investigate the highest-risk integrations early: queued Gmail delivery through the Auth hook, restricted role/RLS behavior, transaction races, and complete Auth-linked restoration. Do not postpone discovering that a baseline cannot operate within the selected free services until launch.

Before considering an implementation change complete:

- [ ] Requirement scope and affected invariants are identified; no accidental P1/P2 feature was added.
- [ ] Code follows feature ownership and server/browser dependency boundaries.
- [ ] Authentication, ownership, verified/active status, direct-RPC protections, and safe serialization are preserved.
- [ ] Changes are atomic where required, with explicit revisions, retries, hashes, locks, and error behavior.
- [ ] Historical versions/results and local draft compatibility are preserved or deliberately versioned.
- [ ] Relevant real-role, concurrency, contract, and browser checks pass; unavailable checks are reported accurately.
- [ ] Migration/backfill/rollback, retention, deletion, backup, and restore implications are covered where affected.
- [ ] New secrets/configuration/jobs have test isolation, bounded runtime, redacted logs, and operational documentation.
- [ ] Architecture/TDD/schema/examples/prompts/decision records are updated where their contracts changed.

Before opening registration, additionally satisfy TDD §16.2: real email setup, provider/version/region verification, bot protection, no account ceiling, measured load/accessibility, job alerts, seven-day encrypted backup capacity, deletion-journal replay, restore drill, and accurate privacy/deletion wording. No deployed behavior is established by this architecture document.

## 18. Requirement and design traceability

| Work area | PRD | TDD | This guide |
|---|---|---|---|
| Identity and privacy | FR-ACC-01–06, FR-SET-01–03 | §3, §6, §10 | §3, §5–6, §9, §12 |
| Collections | FR-COL-01–05 | §5–6, §9–10 | §4, §6–7, §11–12 |
| Import and prompt | FR-IMP-01–09 | §4 | §5, §8, §15 |
| Quiz authoring/history | FR-QUIZ-01–07 | §5–7, §10 | §6–8, §12 |
| Player/recovery | FR-PLAY-01–08 | §6–8 | §5, §7, §10 |
| Practice | FR-PRAC-01–05 | §7–8 | §5, §7, §10 |
| Exam | FR-EXAM-01–04 | §6–7 | §5, §7, §10 |
| Results | FR-RES-01–05 | §5, §7, §9 | §6–7, §11 |
| Progress | FR-PROG-01–06 | §9 | §11, §15 |
| Errors/accessibility/trust | §10–11 | §4, §8, §10, §14 | §5, §8–10, §15 |
| Measurement | §2.3 | §9.2, §13 | §11, §13 |
| Delivery/operations | §12–15 | §10–16 | §12–17 |

FR-QUIZ-08 search remains a later-priority feature. Use the source documents for complete acceptance criteria; this table provides navigation rather than replacing them.


## M1 implementation notes ? 17 November 2026

Identity, encrypted queued mail and collection code is implemented; real hosted signup/resend/recovery now pass through the signed hook, encrypted queue, local SMTP capture and browser. MAIL-05 retains its FND-08 clean GitHub runner prerequisite. See PROGRESS and EMAIL_DEVELOPMENT for actual evidence. Recovery-only session gates use the additional private `recovery_sessions` table; send attempts use content-free `email_send_reservations` for atomic rolling budgets. Both force RLS and are ephemeral, excluded from backups. LIFE must clean recovery rows before profile deletion and remove ended-session rows. Normal learner RPCs remain owned by the restricted learner role; only mail RPCs are granted to service_role and owned by the operator role. Trusted membership and mail eligibility helpers return only a guard decision, never private Auth rows or hidden quiz metadata.

## M2 implementation notes - 17 November 2026

The import and quiz features now implement M2; see PROGRESS for actual checks.
One restricted `quizforge_quizzes` RPC owns learner authoring transactions and
positive library/detail/editor projections. Its create receipts use `quiz-create`
rows with infinity expiry in request_deduplication; retain them for quiz lifetime,
then clean them during lifecycle purge. Metadata/version edit receipts retain the
24-hour contract. The nullable activity_events.import_session_id is content-free
save/start attribution; exports/restores must preserve it. Draft envelopes live in
owner-scoped versioned sessionStorage, including frozen uncertain save requests.
The deferred current-version guard runs as the restricted learner at commit,
with forced RLS, rather than requiring authenticated private-schema access.


## M3 implementation notes - 17 November 2026

`quizforge_attempts(jsonb)` is the restricted caller-JWT learner boundary for
start, authoritative read, Practice check, submit, completed results and per-quiz
history. It follows account -> collection -> quiz -> attempt -> answers locking
and revalidates membership after locking. New starts compare the expected current
version; matching persistent start retries resolve the original pinned attempt
before mutable version checks. Start hashes cover operation, quiz ID, mode and
expected version ID, excluding the transport retry key. Final hashes cover the
full pinned-order question-ID/nullable-choice list; unanswered confirmation is
validated separately. Checks and completion serialize on the same attempt row.

Safe question projections contain only ID, position, text and options. Committed
Practice feedback is a separate projection for checked questions; Exam does not
receive a checked-state field. Completed summary/history reads use stored counts
and version metadata without loading question JSON. Full review reads the pinned
version and persisted selections; it never rescores history. Scoring version 1
remains unchanged. Percentages derive from integers and format to one decimal at
most. Completion dates format in the browser timezone; APIs retain UTC timestamps.
History is descending completion timestamp then descending UUID, default 20,
maximum 100, with an opaque base64url JSON cursor at the HTTP boundary.

Start retry envelopes and player recovery use the shared bounded owner-scoped
sessionStorage namespace. Player recovery stores the attempt/version, position,
nullable choices, update time and any frozen pending submit, without feedback,
keys, explanations or credentials. Authenticated refresh reads the server first,
then merges its checked locks over local selections. Completion/unavailability
clears attempt recovery. Reauthentication stays same-origin and preserves the
same account's pending action. Uncertain submits freeze choices until a matching
retry or authoritative read resolves the outcome. No unfinished cross-device
resume list, timer, cloud autosave or alternate scorer was added.

Migrations 023-025 are additive functions/grants; existing tables and historical
content are unchanged. The trusted start-key availability guard returns only a
boolean, is not granted to callers, and cannot disclose Auth or quiz rows. Deploy
migrations before the compatible app. Backups/restores must preserve attempt
version/title snapshots, start keys/hashes, final hashes, answer locks/timestamps,
counts/scoring version and authoritative events. M4 still owns expiry purging and
quiz/account lifecycle execution; production rollout and remote CI remain gates.

## M4 implementation notes - 17 November 2026

The restricted caller-JWT `quizforge_progress(jsonb)` computes summary/recent and
single-collection coverage from canonical completed attempts. Related counts and
averages share a SQL snapshot; percentages remain exact until final display.
Recent pages use the M3 descending timestamp/UUID cursor (20 default, 100 maximum),
and chronological quiz-history pages carry mode/version labels. No event-derived
score or materialized aggregate was introduced. Dashboard, Progress and collection
pages are private dynamic projections; dates use browser-local formatting.

The learner-owned `quizforge_deletions` wrapper acquires the existing verified,
non-recovery account gate. Its narrow operator-owned private helper can mark an
owned quiz deleting and return safe job receipts after the quiz disappears from
learner RLS. It accepts no caller-selected owner. Lock collection/quiz gates before
the write-rate bucket, consistently with moves/edits. Account deletion is a separate
service-only RPC, called only after the HTTP server verifies explicit confirmation
and the current session's recent password proof. Maintenance and measurement RPCs
are service-only; direct private tables remain unavailable to API roles. All custom
roles remain NOLOGIN/NOBYPASSRLS and do not own tables.

The maintenance worker uses fenced two-minute leases and at most eight small
slices per invocation, with separate journal/Auth IO after database transactions.
Quiz purge removes bounded attempt/answer/version/receipt slices and clears the
pointer safely. Account purge drains the workspace and operational payloads, then
removes Auth and verifies absence before completion. Jobs/ledger have no profile
or Auth FK that can erase necessary retry state. Trusted profile repair/sync and
mail eligibility/enqueue consult account tombstones across the profile/Auth gap.
Retired create/start keys cannot recreate purged content during tombstone retention.

The local journal adapter encrypts UUID-only intent, syncs and verifies stored bytes
and authenticates stable receipts outside this repository and hosted DB snapshots.
It is deliberately unavailable in production; OPS-04 must supply independently
verified private storage, not a successful-dispatch substitute. Failure leaves
content unavailable and purge pending. See [LIFECYCLE.md](./LIFECYCLE.md) for the
receipt contract, key separation/rotation, fault behavior and restore requirements.

A singleton retention job becomes due every 15 minutes and cleans bounded slices.
Completed history/versions survive; unfinished attempts expire at 24 hours and are
purged seven days after expiry. Generic receipts, rate/mail/recovery rows, 90-day
events and eligible 14-day deletion metadata are cleaned without invalidating retry
protection. Failed/pending lifecycle state is retained for repair. Latest operational
status and the retention singleton are constant-size records retained indefinitely;
completed deletion-job metadata is removed with its ledger after 14 days. These
explicit residual defaults preserve the existing architecture and product retention.

`quizforge_measurement` and the restricted report script return content-free cohort
counts using original registration time, Dhaka weeks, matched import-session/attempt
IDs and matured 7/14/28-day windows. Partial/open windows, account-deletion effects,
quiz-event retention and missing-client-event bias are documented. Learners cannot
call this reporting boundary. Browser invalidation clears reachable drafts, fences
late autosave writes, suppresses stale unload guards and excludes its own sender
from cross-tab redirects.

Migrations 026-037 are additive forward changes, including reviewed lock/grant and
retention fixes discovered by real-role/concurrency testing. Preserve deletion
state, journal receipts, job steps and retired keys through export/restore. Restore
must replay the independent journal before learner access. M5 still owns actual
private storage, schedules/alerts, production rollout, remote CI and restore proof.

Production browser regression testing also exposed runtime Ajv compilation in the
existing import page. The same Ajv 2020 schema/options now generate a checked-in
standalone validator before deployment, shared by server/browser semantic callers.
Test/build fail if it is stale. This follows [Ajv's standalone CSP guidance](https://ajv.js.org/standalone.html)
without relaxing production script policy or changing the import contract. Only
the trusted repository schema is compiled; learner-provided content is data.

## M5 implementation notes - 17 November 2026

The operational foundation is implemented; live readiness is still gated in TASKS.
See [ADR 0002](./adr/0002-operational-export-and-journal.md),
[ADR 0003](./adr/0003-private-free-actions-secrets.md) and the
[operations runbook](./runbooks/OPERATIONS.md).

`quizforge_operations(jsonb)` is service-only and owned by the existing constrained
operator. Its two forced-RLS tables hold seven-day daily outcome counters and five
numeric capacity observations. The snapshot exposes only aggregate counts, ages
and status. Next `after()` records bounded save/submit/check outcomes without
changing committed learner responses; no third-party analytics is introduced.

The production journal adapter encrypts before GitHub dispatch and independently
downloads/hashes/authenticates its immutable private artifact on a later lease.
Dispatch alone never advances a purge. Existing local receipts remain compatible;
the forward migration accepts the new `github-v1` receipt grammar. External durable
receipt, retention, free headroom and full restoration-coverage evidence remain
required. A current artifact listing alone cannot establish complete replay.

Docker-free version-1 logical exports use one PostgreSQL snapshot, explicit Auth
users/identities, exact migration sources and actual catalog definitions. They
stream directly through gzip/age without plaintext files. Expired drafts and
ephemeral sessions/mail/rate/recovery state are excluded, with retired start-key
protection retained. The loader requires a clean matching target and replays
verified tombstones before access; the general CLI verifies/inspects only. A separate
explicit-reference controlled drill refuses the source or populated targets and
applies exact archived migrations/data in one transaction. It checks deferred FKs
before re-enabling application triggers. [Real drill evidence](./runbooks/RESTORE_DRILL_2026-11-17.md)
now proves original Auth linkage, fresh sign-in/Auth recovery, pinned history,
two newer deletions and desktop/mobile application behavior. Global journal
completeness, delivered email and recurring operational evidence remain launch gates.

Private GitHub Free workflows use repository secrets on trusted main instead of
unsupported private deployment-environment secrets. Backup/monitor schedules are
explicitly disabled until their operating gates pass. MAINTENANCE_MODE=1 closes
app/Auth/internal HTTP routes before session IO; provider isolation is additionally
required. Migrations 20261117122013 and 20261117130809 are additive and have been checked against the
isolated development database and fresh transactional schema replay. Preserve
applied migration checksums and the version-1 archive reader.
