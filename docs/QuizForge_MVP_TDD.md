# QuizForge — Technical Design Document (TDD)

**Product:** QuizForge  
**Document version:** 0.1  
**Date:** 16 November 2026  
**Release:** MVP / v1  
**Status:** First design draft; user decisions confirmed, engineering defaults proposed  
**Product baseline:** [QuizForge MVP PRD v1.1](./QuizForge_MVP_PRD.md)  
**Audience:** Product owner, developers, reviewers, and QA

> This document defines how to implement the PRD. **Confirmed** decisions come from the design discussion. **Proposed default** identifies an engineering choice introduced in this draft. Unless labeled Confirmed or inherited from the PRD, implementation details below are proposed defaults. No application, service account, paid plan, or deployment has been created by this document.

**Reading guide:** Decisions and scope (§1); architecture and accounts (§2–3); import format (§4); data and APIs (§5–6); quiz behavior and recovery (§7–8); progress (§9); security and operations (§10–13); tests, delivery, and launch (§14–17).

## 1. Design outcome and scope

**Owner-approved amendment, 18 November 2026:** Guest users may use all study
features without registration. Their workspace stays in browser storage, with
each item expiring seven days after creation, and is deleted on successful
sign-in/registration. Guest validation/checking/scoring are browser-local
exceptions to D-10/D-12 and the verified-account baseline; account behavior is
unchanged. See [ADR 0002](./adr/0002-local-guest-workspace.md) for the full contract.

Build a responsive Next.js application using TypeScript, Supabase PostgreSQL, and Supabase Auth. A learner imports externally generated JSON, reviews and corrects it, organizes saved quizzes, completes Practice or Exam attempts, and reviews progress. The server controls answer checking, answer locks, scoring, and persistence. Immutable quiz versions keep historical and in-progress attempts stable after edits.

The pilot uses free services, targets learners in Bangladesh and nearby South Asian countries, and allows **open registration without an application-imposed account-count cap**. The earlier 100-account / 10-simultaneous-learner figures are **initial test targets**, not registration limits or capacity guarantees. User content remains private even though registration is open.

The application runs on Vercel Hobby for the confirmed personal/non-commercial pilot. Supabase uses its Free plan. Authentication messages are sent using **Nodemailer through Gmail SMTP**, as subsequently confirmed. Daily encrypted database exports are retained separately for seven days.

The PRD's exclusions continue to apply: no built-in AI generation, sharing, payments, timers, shuffling, rich media, multiple correct answers, native apps, offline mode, or guaranteed cross-device continuation of unfinished attempts. Limited Markdown and same-tab refresh recovery implement the selected design without adding those features.

### 1.1 Confirmed decision register

| ID | Decision | Status / clarification |
|---|---|---|
| D-01 | Prioritize a maintainable MVP delivered quickly | Confirmed: 1A |
| D-02 | One application with separate internal modules | Confirmed: 2A |
| D-03 | TypeScript and Next.js | Confirmed: 3A |
| D-04 | Managed PostgreSQL and authentication through Supabase | Confirmed: 4A |
| D-05 | Email/password, email verification, and password recovery | Confirmed: 5A |
| D-06 | Zero-based correct-answer index in imported JSON | Confirmed: 6B; index 1 means the second option |
| D-07 | Automatically repair a limited set of JSON syntax problems in Create Quiz | Owner amendment: see the repair allowlist in §4 |
| D-08 | Immutable quiz versions, pinned when an attempt starts | Confirmed: 8A |
| D-09 | Relational application records and JSONB question content per version | Confirmed: 9A |
| D-10 | Server-side checking and scoring in both modes | Confirmed: 10A |
| D-11 | Limited Markdown: emphasis, lists, and code | Confirmed: 11A |
| D-12 | Best-effort refresh recovery in the same tab | Confirmed: 12A |
| D-13 | Vercel application hosting and Supabase database/auth | Confirmed: 13A |
| D-14 | Free services only for the pilot | Confirmed: 14B; no automatic paid upgrade |
| D-15 | Test first at 100 accounts and 10 simultaneous learners | Confirmed: 15B; no account cap after D-19 |
| D-16 | Personal/non-commercial pilot | Confirmed: 16A |
| D-17 | Nodemailer with Gmail SMTP | Confirmed: response to 17 and follow-up clarification |
| D-18 | Bangladesh / South Asia as the initial audience | Confirmed: 18A |
| D-19 | Open signup with no account-count cap | Confirmed: user amendment to 19C; supersedes private-pilot admission |
| D-20 | Automated daily encrypted exports; seven-day retention | Confirmed: 20A |

### 1.2 Product behavior retained from the PRD

- Each quiz belongs to one collection. Nonempty collections cannot be deleted.
- Quizzes contain 1–100 questions, each with 2–6 distinct options and one correct answer. Explanations are optional.
- Practice reveals feedback only after Check Answer and locks checked answers. Selected but unchecked answers are scored at final submission.
- Exam hides feedback until submission and permits answer changes beforehand.
- Correct answers earn one point; incorrect and unanswered questions earn zero. No negative marking.
- Quiz deletion removes its learner-visible attempts. Account deletion removes the learner's workspace.
- The dashboard uses the arithmetic mean of completed attempt percentages, not a pooled question-level percentage.
- English interface; Unicode question content, including Bangla, is supported. Target WCAG 2.2 AA for core workflows.

## 2. Architecture

### 2.1 Components and responsibilities

```mermaid
flowchart LR
    U[Browser] --> N[Next.js pages and API routes]
    U --> A[Supabase Auth]
    N --> A
    N --> R[Restricted database functions]
    R --> D[(Supabase PostgreSQL)]
    A --> H[Signed email hook in Next.js]
    H --> O[(Encrypted email outbox)]
    C[Supabase scheduler] --> W[Worker routes in the same Next.js app]
    W --> O
    W --> M[Nodemailer]
    M --> G[Gmail SMTP]
    B[Daily backup workflow] --> D
    B --> S[Private encrypted backup artifacts]
```

| Module | Responsibility |
|---|---|
| Identity | Signup, login, verification, recovery, session handling, deletion requests |
| Collections | Collection CRUD, quiz membership, deletion guard |
| Import | Parsing, permitted repairs, schema checks, preview, canonicalization |
| Quizzes | Metadata, immutable content versions, editing conflicts, deletion |
| Attempts | Start, safe player payloads, Practice checks, submission, results |
| Progress | Exact PRD aggregates and history queries |
| Operations | Email queue, cleanup, deletion processing, logs, backups |

**Proposed default:** Use the Next.js App Router, server-rendered authenticated page shells, and client components for the editor and player. Use JSON Route Handlers under `/api/v1` for mutations and interactive reads. Server-rendered pages call the same application services directly rather than making HTTP requests to themselves. Keep all privileged code in server-only modules.

The browser talks to Supabase Auth through the supported SDK, but application content is accessed through Next.js and restricted PostgreSQL functions. Never expose answer-key tables or unrestricted score-writing endpoints. Each API request and database function independently checks the current owner and account state.

### 2.2 Proposed implementation tools

| Area | Proposed implementation |
|---|---|
| Runtime | A maintained Node.js LTS release supported by Vercel; pin exact versions at implementation kickoff |
| UI | React through Next.js; CSS Modules; semantic HTML controls |
| Session integration | `@supabase/supabase-js` and `@supabase/ssr`, following the installed SDK's server session flow |
| Data access | Supabase SDK invoking version-controlled SQL functions; no ORM required for v1 |
| Import validation | JSON Schema 2020-12, compiled with Ajv's 2020 validator; semantic checks shared between browser and server |
| Parsing and repairs | `jsonc-parser` scanner/AST with a narrow repair allowlist; reject all remaining parser errors |
| Markdown | `react-markdown` with an explicit element allowlist and no raw HTML plugin |
| Player state | React reducer/context plus tab-scoped `sessionStorage`; server is authoritative for locks and completion |
| Email | Nodemailer, Gmail SMTP, signed Supabase email hook, durable outbox |
| Tests | Vitest for logic; PostgreSQL integration tests; Playwright for core journeys and accessibility checks |
| Delivery | Git-based review, CI checks, Vercel deployment, SQL migrations |

Versions are intentionally not invented here. Record the selected supported releases and commit the lockfile when scaffolding. The parsing and Markdown libraries provide suitable primitives; application policy still defines what is accepted. [JSON parser](https://github.com/microsoft/node-jsonc-parser), [Markdown renderer](https://github.com/remarkjs/react-markdown)

### 2.3 Proposed repository structure

```text
src/
  app/                         # Pages, layouts, auth callbacks, API handlers
  components/                  # Shared accessible UI
  features/
    identity/ collections/ import/ quizzes/ attempts/ progress/
  lib/
    auth/ db/ validation/ markdown/ email/ observability/
supabase/
  migrations/                  # Tables, constraints, grants, RLS, RPCs, jobs
  tests/                       # Isolation, scoring, concurrency, lifecycle
docs/
  quizforge-import.schema.json
  quizforge-import.example.json
tests/e2e/
```

Keep UI, application services, and database access separate within each module. Share pure validation and scoring specifications; authoritative scoring executes in the database transaction described in §7.

## 3. Identity, email, and access control

### 3.1 Account lifecycle

1. A visitor registers with email and password. Supabase owns password storage and authentication tokens.
2. Email verification is required before accessing study data. Registration has no invitation list or total-account ceiling.
3. An idempotent Auth-database trigger creates the profile at signup and mirrors the authoritative registration/verification timestamps. An active but unverified profile cannot access study data. On the next verified login, repair a missing profile from Auth's original timestamps if initialization previously failed.
4. Sign-in establishes the supported Supabase SSR session. Validate identity server-side using the SDK's authoritative user verification flow; do not trust a cookie's decoded contents alone.
5. Password recovery uses a single-use Supabase recovery token. After verification, the learner sets a new password through Supabase. Show a generic recovery response regardless of whether the address exists.
6. Sign-out clears the local session, tab drafts, cached private page data, and player state. Account deletion requires recent reauthentication and an explicit destructive confirmation.

Configure only known callback URLs. Production redirects may target only the production origin and approved relative paths. Development callbacks use local/test credentials. Never accept an arbitrary redirect URL or send password-reset links to a client-supplied destination.

Use Secure, appropriately scoped SameSite cookies with the supported SDK integration. Browser-accessible session credentials, where required by the SDK, must not be confused with server-only service credentials. Protect browser mutations with same-origin checks and CSRF protection; the signed hook and authenticated worker are separate machine endpoints. Authenticated content and responses use private, no-store caching.

### 3.2 Nodemailer and Gmail delivery

**Confirmed:** Nodemailer is the delivery library and Gmail SMTP is the pilot provider. Supabase still generates and verifies account tokens. Nodemailer connects to an SMTP server; it does not replace Supabase Auth. [Nodemailer SMTP](https://nodemailer.com/smtp)

**Proposed default:** Use a dedicated Gmail account with 2-Step Verification and an App Password, stored only in server secrets. Use `smtp.gmail.com`, port 465 with TLS. The authenticated Gmail address is the sender; the display name is QuizForge. Do not use the ordinary Google account password. If this Google account does not permit App Passwords, configure OAuth2 before launch instead. Gmail may rewrite sender addresses and block or limit automated sending. [Nodemailer Gmail guide](https://nodemailer.com/guides/using-gmail), [Google App Passwords](https://support.google.com/mail/answer/185833?hl=en)

Implement a Supabase Send Email HTTP Hook at `/api/internal/auth-email`. Verify its signature against the **raw** request body, enforce timestamp tolerance and replay handling, and reject unsigned requests. Allow only supported account actions: signup, resend confirmation, and recovery. Do not accept a general-purpose recipient/body API. Auth email hooks are available on the Free plan. [Auth Hooks](https://supabase.com/docs/guides/auth/auth-hooks), [Send Email Hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook)

Supabase HTTP hooks have a short execution window, so the hook durably enqueues a message and returns success only after the enqueue commits. Do not perform a slow SMTP exchange inside the hook or start an unawaited background send after returning. This queue is part of the monolith, not a separate deployed service.

**Proposed delivery flow:**

1. Verify the hook and allowlisted action; build the callback using configured origins and Supabase's token hash. Escape all interpolated email content.
2. Encrypt the recipient and token-bearing message payload using authenticated encryption. Save a unique provider event ID, payload digest, encrypted payload, expiry, and state. The outbox has **no foreign key to `auth.users`**, avoiding dependence on the surrounding Auth transaction's uncommitted user row.
3. A Supabase scheduled HTTP call invokes the protected Next.js mail worker every minute, only when eligible queued work exists. Store its secret in Supabase Vault and Vercel secrets. [Scheduler capabilities](https://supabase.com/docs/guides/cron)
4. After the Auth transaction commits, the worker verifies that the user exists and is not being deleted, claims a small batch with expiring leases, decrypts messages, and awaits Nodemailer sends. It checks action/token expiry and cancels obsolete messages.
5. Record SMTP acceptance, not inbox delivery, as `sent`. Remove recipient/token payload immediately on success. Retry transient errors with backoff; expire unsent messages before their tokens expire. Show a resend path with a cooldown.

Worker defaults: batches of at most 10, at most two concurrent SMTP sends, a 10-second per-send deadline, at most three attempts, and a two-minute lease. A claimed batch must fit the configured function duration; process smaller batches when needed. Retry delays: one minute, then five minutes. Recovery and confirmation token lifetimes are proposed at one hour; a queue job may not send a token with less than five minutes remaining. Measure typical delivery within two minutes under the pilot workload; this is a target, not a guarantee.

SMTP delivery cannot guarantee exactly-once email: a worker can crash after Gmail accepts a message but before the database records it. Reuse the same message ID and token on retry, document possible duplicate emails, and rely on single-use token verification. A repeated signed hook with the same ID and payload is a no-op; an ID reused with a different payload fails.

Gmail imposes sending limits; reaching them can delay new registrations and recovery even with unrestricted registration. Keep the provider behind a transport interface so it can change later without changing account ownership. No provider switch or paid plan is authorized by this draft. [Google sending limits](https://support.google.com/mail/answer/22839)

### 3.3 Database authorization boundary

**Proposed default:** Store application tables in a non-exposed `app_private` schema. Expose only an allowlist of PostgreSQL functions in the API schema. Revoke direct table privileges from `anon` and `authenticated`, revoke default `PUBLIC` function execution, and grant only the required RPC execution privileges.

Normal RPCs run as a dedicated `NOLOGIN`, non-table-owner role with no `BYPASSRLS` privilege. Where `SECURITY DEFINER` is required, that role owns the function, the function fixes `search_path`, and all object names are schema-qualified. Table ownership belongs to the migration role. Enable and force row-level security on owned data. Policies require `owner_id = auth.uid()` and an active, verified profile; profile policies check their own owner/status/verification without recursive lookups. Verification timestamps can be set only by the trusted Auth synchronization, never user metadata or a profile-edit request. [Supabase RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security)

RPCs derive the caller from the verified JWT and never accept an authoritative owner ID. They validate input, state transitions, and rate limits even if called directly through Supabase rather than Next.js. Server API checks provide clearer errors; database checks preserve the actual boundary. Service credentials are reserved for tightly scoped email, deletion, backup, and maintenance tasks.

Authoring endpoints intentionally return the owner's answer keys. Player endpoints omit them until feedback is permitted. This is a private self-study product, not proctored assessment: the owner can still inspect their own quiz in the editor. The security promise is isolation between learners and honest player behavior.

## 4. Import contract, repairs, and rendering

### 4.1 External JSON format

The normative structural contract is [quizforge-import.schema.json](./docs/quizforge-import.schema.json). A valid worked example is [quizforge-import.example.json](./docs/quizforge-import.example.json).

```json
{
  "schemaVersion": 1,
  "title": "JavaScript Foundations",
  "topic": "JavaScript",
  "difficulty": "easy",
  "questions": [
    {
      "text": "Which declaration prevents reassignment of its binding?",
      "options": ["let", "const", "var"],
      "correctAnswerIndex": 1,
      "explanation": "`const` prevents reassignment of the binding."
    }
  ]
}
```

`schemaVersion` and `questions` are required. Imported title, topic, difficulty, and explanations are optional. A title and collection are required when saving; the UI may prefill the imported title. Supported difficulty values are `easy`, `medium`, `hard`, and `mixed`. No imported IDs, ownership fields, timestamps, scores, executable code, or additional schema fields are accepted.

**Answer indexing:** index 0 identifies the first option; index 1 identifies the second. The index must be an integer from 0 through `options.length - 1`. Never infer one-based numbering or silently subtract one. User-facing labels can use A, B, C, etc.; their underlying mapping is to the saved zero-based positions.

### 4.2 Validation and resource limits

| Item | Proposed rule |
|---|---|
| Quiz size | 1–100 questions, inherited from PRD |
| Options | 2–6 per question; nonblank and distinct |
| Question text | Nonblank; at most 10,000 Unicode code points |
| Option text | Nonblank; at most 2,000 code points |
| Explanation | Optional; at most 10,000 code points; blank means no explanation |
| Title / topic | At most 160 / 200 code points; supplied values must be nonblank |
| Collection name / description | Nonblank name up to 120; optional description up to 2,000 code points |
| Input payload | At most 2 MiB UTF-8 for raw import and canonical question content separately |
| Collection/quiz save envelope | At most 3 MiB total; checked before parsing |
| Parsing depth | At most 12 nesting levels; expected schema is much shallower |
| Error display | First 50 issues with total issue count, stable paths, and actionable text |

Both per-field limits and the total byte limit apply. Count Unicode code points rather than UTF-16 code units. Preserve Bangla and other Unicode text, line breaks, and code indentation. Compare option distinctness after Unicode NFC normalization and trimming outer whitespace, using case-sensitive comparison; do not rewrite the displayed wording during this comparison. Reject duplicate object keys instead of accepting whichever value the parser keeps.

Validate in the browser for immediate feedback and again on the server before persistence. Database mutation functions repeat structural and domain checks so direct RPC calls cannot bypass them. JSON Schema covers structure, option counts, and answer-index bounds; application/database checks also cover byte size, normalized duplicate options, duplicate keys, and account ownership. Do not claim that schema validation verifies factual accuracy.

### 4.3 Proposed repair allowlist

1. Preserve the original pasted source in the editor.
2. Accept a leading UTF-8 BOM, surrounding whitespace, and a **single complete outer Markdown fence** whose language is empty or `json`. Record the source-offset mapping for error messages. Do not strip code fences embedded inside question strings.
3. Parse strictly. If this fails, permit only removal of trailing commas and JavaScript-style line/block comments **outside strings**, using token-aware scanning.
4. Reparse corrected text strictly, reject duplicate keys, then validate against schema and semantic rules. Any residual error blocks starting Practice. Preserve the original source until save or discard.
5. Apply allowlisted repairs automatically in Create Quiz and report them when the document is valid. Replacing content through the saved-quiz editor still requires repair acceptance.

Do not repair missing questions/options/answers, invalid answer indexes, mixed schemas, truncated JSON, missing brackets, single-quoted strings, or unquoted field names in v1. Do not use `eval`, execute imported code, call an AI service, or run unrestricted regex replacement over string contents. This narrow allowlist implements D-07 while keeping corrections reviewable.

### 4.4 Starting Practice and editing saved quizzes

Create Quiz saves the validated document to the selected collection and opens the existing Practice player directly. The title defaults to the imported title or “Imported quiz.” The first view of the questions is the player. Feedback appears after the learner checks a selected answer or submits the attempt.

The saved-quiz editor, player, and result review use the shared renderer. In the saved-quiz editor, removing the chosen correct option requires an explicit replacement. Reordering updates the answer index deliberately. Questions receive server-generated IDs when a version is saved.

The server validates the canonical document and saves the quiz, first version, and collection membership in one transaction. The subsequent Practice start uses the returned quiz and version IDs. The tab draft preserves the save or start request for idempotent retry. Guests save the quiz and start Practice in one browser-storage transaction.

### 4.5 Markdown policy

Allow paragraphs, line breaks, strong/emphasis, ordered/unordered lists, inline code, and fenced code blocks. Render code as text; never run it. Disable raw HTML, images, embedded media, remote fetching, custom components, and mathematical rendering. Render unsupported links as their text rather than creating active links. Preserve unsupported non-dangerous notation as readable text and explain the limited formatting support in the editor.

Use an explicit renderer allowlist; do not pass content to `dangerouslySetInnerHTML`. Any later Markdown plugin must be reviewed against this allowlist. Correct/incorrect feedback includes text/icons, and charts also expose readable values.

### 4.6 Copyable AI prompt

The application supplies editable topic, difficulty, and question-count controls, then renders this prompt with an example matching the schema:

```text
Create {questionCount} multiple-choice questions about {topic} at {difficulty}
difficulty. Return only a valid JSON object with schemaVersion: 1 and a questions
array. You may include title, topic, and difficulty (easy, medium, hard, or mixed).

Each question must contain:
- text: the question as a string
- options: 2 to 6 distinct nonblank strings, normally 4
- correctAnswerIndex: the ZERO-BASED index of the single correct option
- explanation: an optional string explaining the answer; please include it

Index 0 means the FIRST option. Index 1 means the SECOND option.
Use 1 to 100 questions. Preserve the requested question order.
Use ordinary text or simple Markdown for emphasis, lists, and code.
Do not include HTML, images, links, extra fields, comments, or trailing commas.
Escape quotation marks and newlines correctly inside JSON strings.
Return the JSON only. Follow the supplied QuizForge JSON example exactly.
```

Ship the worked JSON example alongside the prompt and validate it automatically whenever the schema changes. Enforce prompt-control limits locally before copying.

## 5. Data model and invariants

### 5.1 Relationships

```mermaid
erDiagram
    AUTH_USER ||--|| PROFILE : owns
    PROFILE ||--o{ COLLECTION : owns
    COLLECTION ||--o{ QUIZ : contains
    QUIZ ||--|{ QUIZ_VERSION : versions
    QUIZ_VERSION ||--o{ ATTEMPT : used_by
    ATTEMPT ||--o{ ATTEMPT_ANSWER : records
    PROFILE ||--o{ ACTIVITY_EVENT : produces
```

All IDs are UUIDs unless specified. All timestamps are `timestamptz`, stored in UTC. Server timestamps define ordering and completion. UUIDs are identifiers, not authorization controls.

### 5.2 Core tables

| Table | Principal columns | Required invariants |
|---|---|---|
| `profiles` | `user_id` PK/FK to Auth, `status` (`active`, `deleting`), `registered_at`, `verified_at` nullable, `created_at`, `updated_at` | One per account; registration/verification copied from Auth; email/password remain in Auth; deletion or unverified state blocks study access |
| `collections` | `id`, `owner_id`, `name`, `description`, `revision`, `create_key`, `create_hash`, timestamps | Unique `(owner_id, create_key)` and `(id, owner_id)`; normalized name nonblank; duplicate names allowed |
| `quizzes` | `id`, `owner_id`, `collection_id`, `title`, `topic`, `difficulty`, `status` (`active`, `deleting`), `current_version_id`, `revision`, `create_key`, `create_hash`, timestamps | Exactly one same-owner collection and current version; unique `(id, owner_id)` and `(owner_id, create_key)` |
| `quiz_versions` | `id`, `quiz_id`, `owner_id`, `version_number`, `schema_version`, `questions` JSONB, `question_count`, `content_hash`, `created_at` | Unique `(quiz_id, version_number)` and `(id, quiz_id, owner_id)`; immutable content; validated 1–100-question array |
| `attempts` | `id`, `owner_id`, `quiz_id`, `quiz_version_id`, `mode`, `status`, `start_key`, `start_hash`, `title_snapshot`, `started_at`, `expires_at`, `completed_at`, `submission_hash`, score counts, `scoring_version` | Mode `practice`/`exam`; status `in_progress`/`completed`/`expired`; one same-owner pinned version; unique `(owner_id, start_key)` |
| `attempt_answers` | `attempt_id`, `owner_id`, `question_id`, `selected_option_index` nullable, `checked_at` nullable, `is_correct` nullable | PK `(attempt_id, question_id)`; same-owner attempt; question and index must exist in its version; only server writes |
| `activity_events` | `id`, `owner_id`, `event_name`, `occurred_at`, `operation_id`, limited JSONB attributes | Unique event deduplication key; allowlisted names/attributes; never question text or answer keys |

`questions` in a saved version uses the external question fields plus a server-generated `id`. The server creates fresh question IDs for each new version. They are stable within that version, not identifiers for a cross-quiz question bank. Question and option arrays preserve order. Store canonical content without separate question/option tables, as selected in D-09.

Compute the content hash from the validated, deterministically serialized external question content and schema version, excluding generated IDs and editable quiz metadata. Object-key order is canonicalized; question and option order is significant. This makes identical-content saves a genuine no-op even though newly created versions receive new internal question IDs. Validate internal IDs separately for uniqueness and correct version membership.

An attempt's `title_snapshot` preserves its name at start even after a quiz rename. Collection membership remains current: moving a quiz changes which collection's coverage includes it. Historical results still resolve to the pinned version and title. The current collection name may be displayed separately as navigation context.

All learner content reads and mutations require `quizzes.status = active`, including queries reached through versions, attempts, and progress aggregates. A deleting quiz is unavailable immediately, even before physical purge. The deletion-status endpoint exposes only the owner's job metadata.

An attempt stores integer `correct_count`, `incorrect_count`, `unanswered_count`, and `total_count`. Enforce nonnegative counts, `total_count = question_count` of the pinned version, and `correct + incorrect + unanswered = total`. These fields and `completed_at` are null until completion. Calculate score percentages from the stored integers; do not store a rounded percentage as the authoritative score.

### 5.3 Operational tables

| Table | Purpose and retention |
|---|---|
| `request_deduplication` | Short-lived mutation keys, payload hashes, resource IDs, and outcomes; 24-hour retry window for edits/deletes |
| `rate_limit_buckets` | Atomic counters by authenticated subject/action and hashed anonymous subject; expire within 48 hours |
| `email_outbox` | Signed event ID, encrypted recipient/message, payload digest, action, subject reference, state, retry schedule, lease, expiry; remove token payload on send/expiry |
| `maintenance_jobs` | Account deletion and retryable maintenance; server/operator-only access |
| `deletion_ledger` | Account and quiz UUID tombstones with deletion timestamps; exported separately for disaster recovery; no email or content |
| `operational_status` | Last successful backup, worker heartbeat, failure counts, and aggregate capacity observations |

Email metadata without token-bearing payload is retained for seven days, then purged. Activity events are retained for 90 days for pilot cohorts. Expired incomplete attempts and their temporary checked answers are purged seven days after expiry; completed attempts persist until quiz/account deletion. The attempt expiry default is 24 hours after start, explicitly an operational lifetime rather than an exam countdown.

### 5.4 Constraints, indexes, and concurrency

- Use composite foreign keys including `owner_id` so a quiz cannot reference another user's collection, and an attempt cannot reference another user's version. A version pointer must belong to its quiz. Add supporting unique keys for these composite references.
- `quizzes.current_version_id` is a deferred reference so quiz and first version can be inserted atomically. A version cannot disappear while any live attempt refers to it.
- Reject version-content updates through privileges and an immutability trigger. Creating a version updates the quiz pointer and revision in the same transaction.
- Index owned collection lists `(owner_id, updated_at DESC, id)`, quiz lists `(owner_id, collection_id, updated_at DESC, id)`, recent completed attempts `(owner_id, completed_at DESC, id)` with a completed-status predicate, and per-quiz history `(owner_id, quiz_id, completed_at, id)`.
- Index attempt expiry, pending jobs by due time, activity events by owner/time, and outbox jobs by state/next-attempt time. Do not add a broad JSONB index unless a measured query needs it.
- Mutations use a consistent lock order: profile/account gate, affected collections in UUID order, quiz, attempt, then answer rows. Account deletion takes an exclusive profile gate; normal writes take a shared profile gate. This prevents writes from racing an account purge.
- Collection deletion obtains the same collection lock used by quiz creation/moves and checks emptiness inside that transaction. A database restriction remains the final guard. Quizzes awaiting deletion still block physical collection deletion; return `409 DELETION_PENDING` until their purge finishes.
- A quiz deletion request locks the quiz, marks it deleting, and atomically records its tombstone and maintenance job. Hide it and its history immediately. After the independent journal confirms the intent, a purge transaction removes attempts/answers, clears the version pointer, and removes versions and quiz. An in-flight operation either commits before the deletion mark or observes the unavailable quiz and fails; it cannot recreate it.

Use cursor pagination with a stable timestamp-and-ID tie-breaker. Default page size 20, maximum 100. Avoid loading complete question JSON for library listings; use quiz/version summary columns.

## 6. Application interfaces

### 6.1 Common API rules

All routes below use HTTPS. Except authentication and machine endpoints, they require a verified user and active profile. Ownership is resolved server-side. An unknown or other-owner object returns the same `404 NOT_FOUND` response. Responses containing private data use `Cache-Control: private, no-store`.

Success responses use `{ "data": ... }`. Collection responses also include `pageInfo.nextCursor`. Errors use:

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

Use `400` for malformed envelopes, `401` for expired/missing sessions, `403` for unverified/deleting accounts, `404` for unavailable resources, `409` for state/edit conflicts, `410` for an owned expired attempt, `413` for payload size, `422` for content validation, `429` with `Retry-After` for throttling, and `503` for transient service failure. Do not include tokens, raw input, SQL, SMTP details, or stack traces in user responses.

### 6.2 Route contracts

The `/api/v1` prefix is omitted below. All UUIDs and request bodies are validated. `Idempotency-Key` is a client-generated UUID reused for the **same** intended action and payload.

| Method / route | Input | Output / behavior |
|---|---|---|
| `GET /me` | Session | Basic account/profile state; no password fields |
| `POST /account/deletion` | Recent reauthentication proof, explicit confirmation, request key | `202`, deletion request ID; access revoked immediately |
| `GET /collections` | Cursor, limit | Owned summaries and quiz counts |
| `POST /collections` | Name, optional description, request key | `201`, collection with revision |
| `PATCH /collections/{id}` | Name/description, expected revision, request key | Updated collection; `409 EDIT_CONFLICT` if stale |
| `DELETE /collections/{id}` | Expected revision, request key | `204`; `409 COLLECTION_NOT_EMPTY` when applicable |
| `GET /quizzes` | Optional collection ID, cursor, limit | Owned summaries: title, collection, question count, last attempt |
| `POST /quizzes` | Title, collection ID, canonical import document, optional import session ID, request key | `201`, quiz ID, version ID, revision |
| `GET /quizzes/{id}` | — | Metadata, current version ID/count, recent history; no question answer keys |
| `GET /quizzes/{id}/editor` | — | Owner-only current content including answer key and revision |
| `PATCH /quizzes/{id}` | Title/collection/topic/difficulty, expected revision, request key | Updated metadata; no content version for metadata-only changes |
| `POST /quizzes/{id}/versions` | Canonical question content, expected revision and version ID, request key | New immutable version and revised quiz; no-op for identical canonical content |
| `DELETE /quizzes/{id}` | Expected revision, explicit confirmation, request key | `202`, deletion request ID; quiz/history immediately unavailable; purge follows journal persistence |
| `GET /deletions/{id}` | Owner session | Owned quiz-deletion job state only; no deleted content |
| `POST /quizzes/{id}/attempts` | Mode, expected version ID, request key | `201`, attempt ID, pinned version, expiry, safe player questions |
| `GET /attempts/{id}` | — | In-progress safe payload plus server-checked state, or completed summary |
| `POST /attempts/{id}/check` | Question ID, selected option index | Practice-only feedback and persisted lock; repeated same choice returns same result |
| `POST /attempts/{id}/submit` | Full answer list, unanswered confirmation | One completed attempt result; safe to retry the identical payload |
| `GET /attempts/{id}/results` | — | Completed result and full pinned review; `409 NOT_COMPLETED` otherwise |
| `GET /quizzes/{id}/attempts` | Cursor, limit | Completed chronological history, mode, version, counts, score |
| `GET /progress/summary` | — | Quiz/collection counts, completed attempts, average attempt score |
| `GET /progress/recent` | Cursor, limit | Recent completed attempts |
| `GET /collections/{id}/coverage` | — | Current quiz count, attempted count, percentage or empty state |
| `POST /activity/import-started` | Import-session UUID | Idempotent import-start event; no pasted content |

Auth SDK operations handle signup, signin, signout, resend, and recovery with configured Supabase limits and bot protection. The Next.js callback establishes the server session and redirects to a fixed page. A callback link first presents an explicit Continue action before consuming the token, reducing accidental consumption by link scanners. Token-bearing pages have no third-party scripts, use `Referrer-Policy: no-referrer`, and redact URL queries from logs.

Machine routes are separate: signed `POST /api/internal/auth-email`, secret-authenticated `POST /api/internal/jobs/email`, and `POST /api/internal/jobs/maintenance`. They have separate credentials, bounded request bodies, replay/lease controls, and no browser session fallback. Backup export runs outside the web request runtime.

### 6.3 Player and submission DTOs

An in-progress player question contains only `id`, `position`, `text`, and `options`. Omit `correctAnswerIndex`, `explanation`, and correctness-derived fields from unreviewed questions in server-rendered markup, serialized React data, JSON, and caches.

Practice feedback for a checked question contains `questionId`, the locked `selectedOptionIndex`, `isCorrect`, `correctAnswerIndex`, optional `explanation`, and `checkedAt`. An Exam attempt never accepts `/check`.

Submission contains **exactly one entry per question** in the pinned version; `null` explicitly means unanswered:

```json
{
  "answers": [
    { "questionId": "00000000-0000-4000-8000-000000000001", "selectedOptionIndex": 1 },
    { "questionId": "00000000-0000-4000-8000-000000000002", "selectedOptionIndex": null }
  ],
  "confirmUnanswered": true
}
```

Reject missing, duplicate, foreign-version, or unknown question IDs and out-of-range option indexes. The client sends no score, answer key, correctness flag, or authoritative timestamp. If there are null choices and confirmation is false, return `409 UNANSWERED_CONFIRMATION_REQUIRED` with the count, without completing the attempt.

### 6.4 Edit and retry semantics

Every editable resource has an integer revision. The UI sends the revision it loaded. A stale save produces a conflict screen offering to reload or copy the local changes; never silently overwrite a newer edit. Content saves also carry the base version ID. Metadata-only edits increment the revision without rewriting version content.

Create keys for collections, quizzes, and attempts remain unique for the resource's lifetime. Store a canonical request hash alongside each key so reuse with different input returns `409 IDEMPOTENCY_CONFLICT`. Create retries return the existing owned resource; deleted-resource tombstones reject reuse during their retention window. Short-lived generic edit/delete keys are scoped by owner, operation, and resource, with a 24-hour retry window. Retain corresponding tombstone key hashes for at least that retry window. A destructive action's repeated success cannot expose deleted content. Quiz-delete retries return the existing deletion job; the UI distinguishes requested deletion from completed physical purge.

Attempt submission is idempotent by attempt ID and canonical answer hash for the entire lifetime of the completed attempt, rather than relying on a short-lived generic cache. Identical retries return the same persisted result. A different payload after completion returns `409 ATTEMPT_ALREADY_COMPLETED`. A deliberate retake creates a new attempt with a new start key.

## 7. Attempt state and transactional scoring

### 7.1 State machine

```mermaid
stateDiagram-v2
    [*] --> InProgress: Start pins current quiz version
    InProgress --> InProgress: Practice check locks one question
    InProgress --> Completed: Atomic submission
    InProgress --> Expired: Operational expiry
    Completed --> [*]: Historical read only
    Expired --> [*]: Start a new attempt
```

Per-question Practice states are `unanswered`, `selected_unchecked`, and `checked_locked`. Unchecked selections live in the tab. The first successful server check persists the chosen answer and lock. Navigation does not change these states. Exam selections remain editable locally until submission and have no checked state.

The 24-hour expiry applies only while an attempt is in progress. Completed history and identical completed-submit retries do not expire after 24 hours.

### 7.2 Start transaction

1. Verify the active owner and lock the quiz consistently with edits/deletion.
2. Compare the expected current version. If the quiz changed since the learner opened it, return `409 QUIZ_UPDATED` and offer to start the updated quiz; do not silently pin an unexpected version.
3. Resolve the persistent start key and request hash. Return an existing matching attempt on retry.
4. Insert an in-progress attempt pinned to that version, with the title snapshot, server start time, and 24-hour expiry.
5. Record one `attempt_started` event in the transaction and return the safe question payload. Do not return answer keys.

Later quiz edits affect future attempts only. An attempt already started continues using its pinned version. A later metadata rename does not change its title snapshot.

### 7.3 Practice check transaction

1. Verify owner, active profile, quiz availability, Practice mode, in-progress status, and unexpired lifetime.
2. Lock the attempt row. Validate the question ID and zero-based option index against its pinned version.
3. If the question is already checked with the same choice, return persisted feedback. If checked with a different choice, return `409 ANSWER_LOCKED` and the authoritative locked choice.
4. Otherwise compare against the pinned key and insert the checked choice, correctness, and timestamp atomically.
5. Commit before revealing feedback. On failure or timeout, keep the local selected choice and retry/reconcile. Do not show success or lock the UI permanently until the server outcome is known.

Concurrent checks and submission use the same attempt row lock, ensuring one consistent order. If submission wins, a late check cannot change the completed attempt. If a check wins, submission must honor that persisted choice.

### 7.4 Submission transaction

The database operation performs these steps within one transaction:

1. Resolve ownership and lock the attempt. Reject an unavailable quiz or expired/ineligible attempt.
2. Validate and canonicalize the complete answer list into pinned question order, then compute its hash. Validate the unanswered confirmation separately from the answer hash.
3. If completed, return its result for an identical hash, or reject a different payload. Never score a second result for the same attempt.
4. For Practice, compare every persisted checked choice with the submitted choice. On mismatch return `409 ANSWER_LOCKED`; let the UI reconcile and resubmit. Unchecked selected choices are evaluated normally.
5. Calculate all correctness against the pinned version. Insert/update the final answer rows, including explicit unanswered rows. Checked rows cannot be altered.
6. Save counts, `scoring_version = 1`, completion time, submission hash, and status `completed`. Record the one completion event in the same transaction.
7. Commit, then return the persisted result. UI success and progress refresh occur only after this commit is confirmed or recovered by a read.

If the response is lost after commit, the unchanged retry or a subsequent GET returns the original result. If the transaction fails before commit, no partial result or completion event remains. Use uniqueness and row locks rather than a disabled Submit button as the correctness mechanism.

### 7.5 Scoring examples and display

`scorePercent = 100 × correctCount / totalCount`.

| Example | Correct | Incorrect | Unanswered | Result |
|---|---:|---:|---:|---:|
| PRD example, five questions | 2 | 1 | 2 | 40% |
| Three questions | 1 | 2 | 0 | 33.3% displayed |
| No answers selected, five questions | 0 | 0 | 5 | 0% |

Use full precision for calculations and averages; display to at most one decimal place consistently, removing a trailing `.0`. Store integer counts, never recompute past outcomes from the current quiz version, and freeze the scoring version for completed attempts.

## 8. Refresh recovery, failed requests, and multiple tabs

**Confirmed:** Best-effort same-tab recovery. **Proposed default:** Store an account-scoped envelope in `sessionStorage` containing a storage schema version, attempt ID, pinned version ID, selections, current question index, last-update time, and any pending submission payload. Keep a separate bounded import/editor draft with the original source and accepted repair state. Never persist passwords, auth tokens, answer keys, or SMTP secrets in these envelopes.

On refresh, verify the current account, fetch the attempt, and merge the tab's unchecked choices with server-authoritative checked choices. If the attempt is complete, open results and discard stale local choices. If the version IDs differ, storage is malformed, the attempt expired, the quiz was deleted, or the account changed, discard that recovery state and explain the appropriate next action. An in-progress attempt always uses its pinned version, not the current quiz version.

Catch quota/unavailable-storage errors and continue in memory with a clear notice that refresh recovery is unavailable. Keep saved selections within payload limits. Browser recovery is not a security or durability guarantee; some browsers can restore closed tabs, and there is no cross-device resume UI or cloud saving of unchecked selections.

After sign-out, account deletion, confirmed completion, or explicit discard, clear account-scoped drafts. Notify other open tabs of sign-out so they clear private state. If two tabs operate on the same attempt, server locks and final submission win; stale tabs reconcile rather than overwrite. Starting a new attempt normally creates a separate ID in each tab.

If connectivity fails, navigation and unchecked choices remain local. Check Answer, final submission, and saves show a retry state. Preserve a pending submission unchanged until its outcome is known; do not let a user unknowingly change the payload and retry an already committed attempt. A login-expiry dialog allows same-origin reauthentication and then retries the same action. Work remains available where browser storage permits.

Use application navigation guards and `beforeunload` where supported, without claiming every browser will show a warning. A transient connection loss does not add an offline mode: server operations still require connectivity.

## 9. Progress and pilot measurement

### 9.1 Learner-facing queries

Compute aggregates from completed attempts with indexed SQL queries; no materialized aggregate table is required at the initial target. Dashboard queries use one consistent database snapshot when related counts must agree.

| Value | Definition |
|---|---|
| Saved quizzes / collections | Current owned records; quizzes must have active status |
| Completed attempts | Count where status is completed, including retakes |
| Average attempt score | Arithmetic mean of each completed attempt's exact percentage |
| Recent activity | Completed attempts ordered by completion time and ID |
| Per-quiz history | Completed attempts for that quiz, including all versions and modes |
| Collection coverage | 100 × current quizzes in that collection with at least one completed attempt / current quiz count |

Example: a 1/1 attempt and a 1/9 attempt average to **55.6%**, not 20%. For an empty collection, coverage is `null` with an empty state; for no completed attempts, average score is `null`, not zero. One attempt gets a score, not a fabricated trend. Identify mode and version in history so learners can understand comparisons across edits and Practice/Exam sessions.

Moving a quiz carries its completed-attempt coverage into its new collection. Editing a previously attempted quiz does not reset coverage. Deleting a quiz removes its attempts from learner-facing totals, averages, and history. These behaviors follow the PRD's current-quiz and deletion rules.

### 9.2 Product measurement

Use minimal first-party events in PostgreSQL for the pilot. Do not add session replay or send quiz content to third-party analytics. Record authoritative signup/verification timestamps, `import_started`, `quiz_saved`, `attempt_started`, and `attempt_completed`, with pseudonymous owner IDs, operation IDs, mode, and timestamps only where needed. Registration cohorts include unverified signups; use Auth's original registration time rather than first login or profile-repair time. Validation failures may record an error code and schema version, never pasted text.

Server transactions produce authoritative save/start/complete events; a client cannot create a completion event or choose its timestamp. An import-start event is best-effort and deduplicated by an account-scoped import-session UUID, rotated after 30 minutes of inactivity. Mark client-event loss as a measurement limitation. Events for deleted accounts are removed; quiz-deletion aggregates can retain content-free historical activity until event retention expires, with that difference documented in internal reports.

Implement the PRD metrics as follows:

- **Weekly active completers:** distinct users with an attempt-completed event in the reporting week.
- **Activation:** registered users who both save a quiz and complete a first attempt within seven days; report only cohorts whose observation window is complete.
- **Import completion:** learners with an import start and successful save in the same import session, divided by learners starting an import during the reporting period.
- **Attempt completion:** completed starts / all starts, matched by attempt ID; show still-open observation windows separately.
- **Week-4 return:** activated users completing an attempt during days 22–28 after signup, divided by eligible activated users.
- **Repeat practice:** activated users completing a second attempt within 14 days of signup; this anchor is a proposed clarification of the PRD's measurement wording.

Store timestamps in UTC; use `Asia/Dhaka` for pilot reporting weeks (Monday through Sunday) and the learner's browser timezone for displayed completion dates. Publish cohort exclusions, event retention, deletions, and missing-client-event limitations with internal metric reports. These reports measure activity, not verified subject mastery.

## 10. Security, deletion, and operational limits

### 10.1 Controls required by the design

- Validate ownership, verification status, account state, and allowed operations on every server call and RPC. Test with two distinct learners, not only an administrator.
- Never ship service-role credentials, SMTP credentials, hook secrets, encryption keys, database passwords, or backup decryption keys to the browser. Exclude secrets from source control, preview builds, URLs, logs, and error reporting.
- Prevent answer-key leakage in the player and shared caches. Owner authoring/result views remain intentional exceptions. Test rendered HTML, React payloads, network responses, and unauthorized direct database API calls.
- Use parameterized queries or typed RPC arguments. Imported strings are data. Do not build SQL or executable JavaScript from them.
- Apply CSP and other security headers appropriate to the chosen Next.js release; prohibit framing and unnecessary third-party script/image destinations. Any syntax highlighter must render text only.
- Verify the raw-body hook signature before parsing trusted email instructions. Authenticate worker invocations separately. Use narrow credentials and rotate them on suspected disclosure.
- Add bot protection to public signup/recovery through Supabase's supported integration, with accessible retry/error states. Ordinary study use does not require repeated challenges.

### 10.2 Rate limits without an account-count cap

Open registration has **no maximum account count**. Per-request validation, service quotas, and abuse throttles still apply. These protect the service and do not function as a waitlist or invitation system.

**Proposed starting values, to tune during testing:**

| Action | Limit / enforcement |
|---|---|
| Auth email requests | Supabase controls plus 60-second resend cooldown; per-address and per-IP limits, avoiding reliance on IP alone for shared networks |
| Gmail sends | Rolling provider-aware budget; initially 400 messages per 24 hours for a dedicated personal Gmail account, with warning at 300; allow no unbounded queue growth |
| New quiz/version writes | 20 per user per minute |
| Attempt starts | 10 per user per minute |
| Practice checks | 120 per user per minute |
| Submission | 20 per user per minute; known identical completed retries can return without rescoring |
| Reads | 300 per user per minute with pagination and response bounds |
| Anonymous hook / worker access | Reject unauthenticated/invalid signatures before work; edge controls for abusive traffic |

Use database-backed atomic rate counters for RPC operations; process-memory counters alone do not cover multiple server instances. Store only short-lived keyed hashes for address/IP rate buckets. Do not log raw recovery addresses. Failures return retry guidance and preserve local work. Account creation and sending budgets are different: signup can require retry when email service capacity is unavailable, without imposing a total-account limit.

### 10.3 Deletion lifecycle

**Proposed default:** No trash/recovery feature in v1. Confirmations explain what is removed. A quiz-deletion request immediately hides the quiz and its results, prevents further attempts/checks/submission, and queues a durable purge. Persist its deletion intent independently, then atomically remove its versions, answers, completed/incomplete attempts, and quiz from live tables. Show a pending-deletion state until the purge is confirmed. Target completion within 24 hours and alert on failed jobs. Empty collection deletion removes only that collection; a collection waiting for quiz purges shows that reason if deletion is temporarily blocked.

Account deletion proceeds as a retryable operation:

1. Reauthenticate, show consequences, and record the explicit request.
2. Mark the profile `deleting` under the account lock; deny study access immediately and sign out the client. Cancel unsent account mail and stop new writes.
3. Persist a minimal deletion tombstone to the independent recovery journal described in §12. Remove the user's quizzes, attempts, collections, activity events, drafts where locally reachable, and operational payloads.
4. Delete the Supabase Auth identity through its administrative API. Do not claim one transaction spans PostgreSQL and the Auth administration service. Retry failures idempotently until both sides finish.
5. Mark deletion completed only after live-data and identity removal succeed. Target completion within 24 hours; failed jobs require operator attention. Minimal non-content job status and UUID tombstones survive only for their documented operational retention.

Backups can contain pre-deletion data until seven-day expiry. Do not promise instant erasure from every backup or provider-operated log. The product's deletion explanation must state this retention. Retain deletion tombstones for 14 days, longer than the backup window, and replay them before any restored database becomes accessible. Provider-held metadata follows each service's retention controls; the TDD does not assert a legal compliance certification.

## 11. Hosting, environments, and release management

### 11.1 Regional deployment and free services

**Proposed default:** Supabase `ap-southeast-1` and Vercel `sin1` in Singapore. This is a supported shared region reasonably placed for the selected audience; measure latency from Bangladesh before launch. Mumbai is another shared-region candidate if measurements and availability favor it. Use a specific Supabase region and explicitly configure Vercel's function region rather than relying on platform defaults. [Supabase regions](https://supabase.com/docs/guides/platform/regions), [Vercel regions](https://vercel.com/docs/regions)

| Component | Pilot configuration | Constraint / response |
|---|---|---|
| Next.js | Vercel Hobby; one function region; default hosted URL | Personal/non-commercial use confirmed; review eligibility if the project purpose changes |
| Database/Auth | Supabase Free | Monitor database size, transfer, compute pressure, auth limits, and possible inactivity pausing |
| Email | Dedicated Gmail account through Nodemailer | Delivery throttles/security blocks can affect verification and recovery |
| Scheduler | Supabase Cron and HTTP invocation | Jobs stop if the database is unavailable; worker leases survive retries |
| Source/CI/backups | Proposed private GitHub repository and free included Actions resources | Account-wide build minutes and artifact storage are finite; stay within included allowance |
| Application domain | Vercel-provided subdomain | No domain purchase needed for this pilot |

As checked for this draft, Supabase Free lists a 500 MB database, 5 GB egress, two active projects, and inactivity pausing after one week. These are provider limits, not app account caps. Recheck plans before launch. [Supabase pricing](https://supabase.com/pricing)

Vercel Hobby restricts use to personal/non-commercial purposes and runs application functions in one selected region. No automatic paid upgrade is part of this design. [Vercel terms](https://vercel.com/legal/terms), [Function regions](https://vercel.com/docs/functions/configuring-functions/region)

### 11.2 Environment separation

- **Local:** Local Supabase, seeded synthetic accounts/quizzes, and an email capture service. No production SMTP or user data required.
- **Preview/test:** A second free Supabase project if the account has an available project slot. Preview deployments use only test secrets and data. If the slot is unavailable, run integration tests locally/CI and keep previews isolated from production data; do not silently share production credentials.
- **Production pilot:** One stable Supabase project, Vercel production deployment, Gmail sender, scheduler, and private backup storage.

Use synthetic seed data. Production migrations are explicit release steps, not side effects of opening a preview. Exact callback allowlists and each environment's secrets are independent. Disable production email and background jobs in tests unless the test explicitly exercises them with approved recipients.

### 11.3 Configuration inventory

| Configuration | Visibility / owner |
|---|---|
| Supabase URL and publishable key | Browser-safe configuration; authorization still enforced in database |
| Application origin and allowed callback paths | Environment-specific, reviewed configuration |
| Supabase server/admin credential | Server-only, limited operational modules |
| Auth hook signing secret | Auth configuration and receiving server only |
| Gmail user and App Password or OAuth credentials | Email module only; never pasted into this document |
| Outbox encryption key and key ID | Server-only; separate from backup encryption |
| Worker invocation secret | Supabase Vault and Next.js worker verification |
| Backup connection credential | Backup workflow only; least privileges sufficient for the tested export |
| Backup public encryption key | Backup workflow; private decryption key kept separately by owner |
| Recovery-journal encryption and repository credential | Maintenance module only; narrow access to private journal storage |

Document rotation and recovery procedures in the implementation runbook. Recreate Vault secrets from the owner's secret inventory after a restore rather than depending on a database dump to recover their root key. Configure any available provider data-use controls consistently with the PRD's private-content expectations.

### 11.4 CI, migration, and rollback sequence

1. Run type checks, lint, production build, import/schema tests, transactional database tests, and critical browser journeys.
2. Apply migrations to a fresh local database and an upgrade fixture. Review grants and exposed functions as part of every schema change.
3. Create a successful pre-release encrypted backup before migrations that alter stored data or contracts.
4. Apply backward-compatible production schema changes, then deploy the compatible application version. Keep old RPC contracts during the transition where needed.
5. Smoke-test signup/recovery with designated test accounts, import, Practice, Exam, results, isolation, and jobs.
6. On an application regression, redeploy the previous compatible build. Do not undo database changes blindly. Prefer a forward fix; database restore is an incident operation because it can discard newer work.

Pin dependency versions in the lockfile, use reproducible installs, and pin CI actions to reviewed immutable references. A production build passing is necessary but does not prove data isolation or scoring correctness.

## 12. Backups and disaster recovery

### 12.1 Backup mechanism

**Confirmed:** Daily automated encrypted exports, retained for seven days. **Proposed mechanism:** A private GitHub Actions workflow at **04:17 Asia/Dhaka** (22:17 UTC on the previous date), with manual execution available for releases and incidents. Store only encrypted backup artifacts in private storage separate from Supabase. Never commit database dumps to source control or publish them as public workflow artifacts.

Free Actions storage and compute are shared with the owner's other workflows. Configure a zero-spend policy and validate the account's remaining allowance before enabling the job. The complete seven-day backup set must fit the available allowance with headroom. If it does not, identify another free private storage destination or revise the operating plan explicitly; do not shorten the agreed retention silently. [GitHub usage and billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)

GitHub's schedule can be delayed or dropped, so daily backup is an operational target with monitoring, not a guaranteed 24-hour recovery boundary. Failed runs notify the operator through the workflow system; a separate heartbeat check flags a last successful backup older than 26 hours. [Scheduled workflow behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

### 12.2 Export contents and verification

1. Use a PostgreSQL/Supabase-supported export procedure pinned to the project's database/CLI versions. Connect through a supported direct or session-pooled administrative connection, not a transaction pooler for a session-dependent dump.
2. Export application data in one consistent snapshot. Include profiles, collections, quizzes, versions, completed attempts/answers, retained activity, and deletion tombstones, together with the Auth user/identity records needed to preserve account linkage. Document exact managed Auth tables in the tested runbook; do not assume an arbitrary default dump includes everything needed.
3. Include application schema, constraints, indexes, grants, RLS, functions, migration version, and role definitions needed for restoration. Do not overwrite Supabase-managed system ownership blindly. Customizations to managed schemas must be restored deliberately. [Supabase backup/restore procedure](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
4. Exclude live session/refresh-token state, token-bearing email jobs, ephemeral rate buckets, and expired draft attempts. Recreate jobs and external service settings from reviewed configuration. Sessions are invalidated after a disaster restore; learners sign in again and request fresh recovery links if needed.
5. Add a manifest with timestamp, application commit, migration version, export tool versions, included/excluded objects, row counts, and hashes. Compress and encrypt using an established tool such as `age` and the owner's public recipient key. The backup runner does not need the private decryption key.
6. Verify the archive is nonempty, its manifest is complete, encryption succeeded, upload completed, and retention is seven days. Keep only encrypted artifacts; remove temporary plaintext from the ephemeral runner. Record success only after upload confirmation.

### 12.3 Deletion journal and restore procedure

**Proposed default:** Keep a separate encrypted deletion journal in private maintenance storage, using minimal account/quiz UUID tombstones. With the proposed GitHub setup, dispatch a restricted journal workflow that creates an encrypted Actions artifact, then verify the artifact receipt before completing the purge. Use a stable deletion-request ID for deduplication. Do not commit tombstones as tracked files, where Git history would defeat time-based retention.

A restricted maintenance job persists each tombstone before marking deletion fully complete; journal-write failures are retryable and visible. Live content is inaccessible immediately while any delayed purge completes. These artifacts are independent of database snapshots and retained for 14 days, with their storage/runner use included in the free-budget check. This avoids resurrecting deleted records when restoring an older backup.

Recovery steps:

1. Put the application in maintenance mode; disable outgoing mail and scheduled mutation jobs.
2. Retrieve and decrypt a verified backup in a controlled environment. Confirm its migration/tool versions and manifest.
3. Restore into a clean compatible target using the tested Supabase procedure. Restore custom application roles, schema, data, policies, and functions in the correct order, while respecting managed Auth objects.
4. Apply the latest independent deletion journal. If that journal cannot be verified, keep restored content inaccessible until deletions are reconciled.
5. Recreate secrets, callback settings, and scheduled jobs from the secret/configuration inventory. Do not replay old email jobs or restore active sessions.
6. Run integrity checks, owner-isolation tests, sample score checks, sign-in/recovery tests, and representative history queries. Confirm RLS and triggers are enabled after any restore-specific adjustments.
7. Switch the application to the restored database, re-enable jobs, and take a new verified backup. Explain the actual recovery cutoff if work was lost.

**Proposed targets:** recovery point of the latest successful daily backup, ordinarily about 24 hours; service restoration within one working day with the owner available. Neither is an SLA. Perform a full restore drill before public registration opens and monthly during the pilot. A backup is not considered proven until account access, ownership, and historical results have been restored successfully.

## 13. Quality targets, monitoring, and capacity

### 13.1 Initial test dataset and load

Test with 100 synthetic accounts, up to 20 saved quizzes per account, an average of 20 questions, two content versions, and ten completed attempts per quiz, plus separate 100-question and 2 MiB boundary fixtures. Use an isolated environment and record actual database/backup size. This is a test dataset, not a per-user product quota.

Run 10 concurrent learners through mixed library reads, imports, Practice checks, Exam submissions, and progress queries for at least 15 minutes. Report p50/p95 latency, error rate, database pressure, and cold-start behavior. Repeat from a Bangladesh-representative network where possible. Exclude email inbox latency from API response measurements and measure it separately.

**Proposed acceptance targets under that tested load:**

| Operation | Target |
|---|---|
| Library/progress API reads | p95 at or below 1 second |
| Practice check | p95 at or below 1 second |
| Final submission | p95 at or below 2 seconds, with no duplicate result |
| 100-question import validation | Usable UI throughout; target at or below 1 second on a representative midrange phone; move work into a Web Worker if measured blocking requires it |
| Unexpected server errors | Below 1% in the controlled load test; zero scoring/isolation/data-loss defects |
| Typical verification/recovery email | SMTP acceptance within 2 minutes under pilot load; inbox delivery measured separately |

These are engineering targets to validate, not measured results or promises of unlimited growth. Open registration does not change the finite capacity of free services.

### 13.2 Observability

Record request ID, route/action, duration, outcome code, deployment version, and pseudonymous object references where needed. Exclude passwords, tokens, email bodies, raw JSON, question text, answers, and keys. Keep short-lived application logs for seven days where configurable; document any provider-controlled differences.

Track failed saves/submissions, conflict rates, rejected cross-owner requests, outbox age/retries, maintenance failures, latest successful backup, database size, transfer, and Gmail send budget. Alert on repeated worker/backup failures, mail age beyond five minutes, and capacity crossing 70%, 85%, or 95% of the applicable allowance. Choose the owner's notification destination during deployment; no notification is sent as part of drafting this TDD.

Use minimal provider logs and internal status queries initially. Prefer free included monitoring features; selecting an additional monitoring vendor is not a confirmed requirement. An admin status view is operator-only and may initially be a documented database/dashboard check rather than another product screen.

### 13.3 Capacity response

First optimize queries, paginate, compress safe responses, and purge only expired operational data according to retention. Do not delete saved quizzes, completed attempts, or immutable versions referenced by attempts to save capacity. No automatic account-count cap, paid upgrade, or reduction of the agreed backup retention is permitted by this design. If free capacity cannot support observed demand, present an explicit operating decision before changing those constraints.

## 14. Verification plan

These are implementation acceptance tests. They have **not** been run against an application; only document/schema checks can be run at this stage.

| Test area | Required scenarios |
|---|---|
| Import structure | Valid sample; 1/100/101 questions; 2/6/7 options; zero-based index boundaries; fractional/negative/string indexes; missing schema version; unknown fields |
| Semantic validation | Blank Unicode text; exact/normalized duplicate options; byte limit; nested payload limit; duplicate JSON keys; Bangla text and code indentation |
| Repairs | One outer fence; comments/trailing commas outside strings; comment-like text inside strings; reject truncation/single quotes; original source retained; repair consent |
| Rendering | HTML/script payloads displayed safely; images/URLs never fetched; code never runs; preview/player/review parity |
| Identity | Signup verification; Gmail send/retry; recovery for existing/nonexisting email; expired/reused token; callback allowlist; session expiry; signout clears drafts |
| Authorization | Two-owner read/write/delete isolation; foreign collection/version IDs; direct RPC attacks; revoked table access; user cannot set score or mutate checked rows |
| Versions | Edit while another tab takes quiz; old results unchanged; title rename preserves snapshot; identical content no-op; stale edit conflict |
| Practice | Check feedback and lock; duplicate same/different checks; unanswered completion; selected unchecked choices scored; missing explanation label |
| Exam | No key/explanation in pre-submit HTML/JSON; free answer revision; `/check` denied; unanswered warning; full review only after completion |
| Submission | Concurrent identical submissions; changed retry; response lost after commit; rollback on failure; check-vs-submit race; invalid/duplicate/missing question IDs |
| Recovery | Refresh merge; storage unavailable/full; account switch; expired attempt; deletion during attempt; two tabs; reauthentication with pending submission |
| Progress | 2/5 = 40%; mean of 1/1 and 1/9 = 55.6%; no-attempt null; empty coverage; move/delete effects; mode/version history labels |
| Deletion | Nonempty collection race; delete vs start/submit; account purge retries; Auth failure; external tombstone replay after restore |
| Jobs | Signed-hook forgery/replay; enqueue failure; Auth-transaction visibility; worker crash/lease retry; SMTP accepted-but-not-recorded; expired tokens not sent |
| Backups | Scheduled success/failure; encrypted-only artifacts; seven-day expiry; missing secret; independent journal; full restore including Auth linkage and RLS |
| Accessibility | Keyboard-only complete journey; focus after navigation/errors; radio labels; feedback announcements; color-independent results; readable chart/table values |
| Browsers/layout | Current supported Chrome, Edge, Firefox, and Safari; Android Chrome and iOS Safari; narrow mobile through desktop layouts |

Use property-based tests where they protect invariants: counts sum to total, scores stay in 0–100, answer indexes never exceed option bounds, and repairs never change string contents. Database concurrency and isolation tests must run with realistic roles and separate connections. UI-only mocks do not prove transaction correctness.

## 15. PRD traceability and delivery sequence

### 15.1 Requirement mapping

| PRD requirement group | Design coverage | Principal acceptance evidence |
|---|---|---|
| FR-ACC-01–06; FR-SET-01–03 | §3, §6, §10 | Verified signup/recovery, owner isolation, deletion lifecycle |
| FR-COL-01–05 | §5, §6, §9 | CRUD, nonempty deletion guard, membership/coverage |
| FR-IMP-01–09 | §4 | Matching prompt/schema/sample, repairs, corrections, atomic save |
| FR-QUIZ-01–07 | §5–7, §10 | Library, editing/moves, immutable history, deletion |
| FR-PLAY-01–08 | §6–8 | Navigation, separate attempts, saved results, loss/recovery messaging |
| FR-PRAC-01–05 | §7–8 | Server checks/locks and final evaluation of unchecked choices |
| FR-EXAM-01–04 | §6–7 | No early feedback, editable choices, confirmed submission |
| FR-RES-01–05 | §5, §7, §9 | Persistent exact results, full pinned review, retry |
| FR-PROG-01–06 | §9 | Correct averages, coverage, history, and empty states |
| PRD §10–11 | §4, §8, §10, §14 | Error handling, trust, mobile access, accessibility |
| PRD measurement framework | §9.2, §13 | Defined events/cohorts and operational feedback |

FR-QUIZ-08 (search) remains P1 and is not added to launch scope. The diagram and interface list describe implementation components, not extra product features.

### 15.2 Implementation milestones

| Milestone | Engineering scope | Exit condition |
|---|---|---|
| M0 — Foundation | Next.js setup, local/preview environments, migrations, role boundary, CI, import contract | Reproducible build; isolation test proves denial by default |
| M1 — Workspace | Supabase email/password, Nodemailer/Gmail hook/outbox, account controls, collections | Real verification/recovery tested; collection journeys work |
| M2 — Quiz creation | Strict import and repairs, preview/editor, immutable versions, library | Representative valid/invalid inputs complete import-to-library flow |
| M3 — Attempts | Player, transactional checks/submission, retries, refresh recovery | Both modes pass correctness and concurrency scenarios |
| M4 — History/progress | Pinned review, metrics, collection coverage, deletion | Editing/moving/deleting respects historical and aggregate semantics |
| M5 — Pilot readiness | Load/accessibility checks, jobs, monitoring, encrypted backups, restore drill | Launch checklist satisfied within free-service constraints |

No development dates or effort estimates are asserted. Validate the riskiest integrations early: Gmail delivery through the queued hook, restrictive database roles/RLS, transaction races, and complete backup restoration.

## 16. Proposed defaults and launch prerequisites

### 16.1 Defaults introduced by this draft

The user confirmed the twenty design choices, not every implementation detail. The following remain clearly identified proposals for engineering review:

- App Router with JSON Route Handlers; restricted RPC database boundary; no ORM for v1.
- Singapore co-location, subject to actual regional availability and measured latency.
- JSON field names/schema version, narrow repair allowlist, payload limits, and validation libraries.
- Metadata revisions, persistent create keys, transactional submission contract, and 24-hour unfinished-attempt expiry.
- Durable encrypted email outbox and scheduled workers to honor Nodemailer/Gmail within hook time constraints.
- Dedicated Gmail account with App Password where available, otherwise OAuth2.
- Private GitHub Actions backup storage, independent encrypted deletion journal, and recovery targets.
- Operational retention, rate limits, minimal first-party events, monitoring thresholds, and test targets.

They are documented concretely so development can be reviewed without another round of minor library-selection questions. Changes that alter user-visible PRD behavior require a product decision; implementation refinements that preserve the behavior can be reviewed during development.

### 16.2 Launch checklist

- [ ] Gmail sender is configured, credentials stored securely, and verification/recovery work from the deployed environment with real designated test recipients.
- [ ] Supabase hook, queue, worker schedule, bot protection, rate limits, and failed-email monitoring are configured and exercised.
- [ ] Production region, exact supported dependency versions, callback origins, and free-plan eligibility/remaining quotas are recorded.
- [ ] Public registration has no invitation or account-count cap; private content is still isolated.
- [ ] Database grants, RLS, RPC input validation, immutability, and concurrency tests pass with nonprivileged users.
- [ ] Core PRD journeys, mobile layouts, and keyboard/screen-reader behavior pass acceptance checks.
- [ ] The 100-account / 10-concurrent-learner workload is measured and the chosen performance targets are assessed.
- [ ] Daily encrypted exports and seven-day retention fit the actual free storage allowance, and failure alerts reach the owner.
- [ ] A full restore drill proves Auth linkage, data ownership, completed scores, RLS, and deletion-journal replay.
- [ ] User-facing privacy/deletion explanations match active-data and backup retention; provider-controlled retention differences are documented.
- [ ] Free-service capacity and Gmail limits have a documented operator response; no paid resources are enabled automatically.

## 17. Document validation and source notes

The PRD attachment and workspace copy matched by SHA-256 when this draft was prepared. The PRD itself is unchanged. This TDD is a new project artifact, with a separate external-import schema and worked example.

**Document checks completed:** The schema passed JSON Schema 2020-12 meta-validation and 62 structural/example/boundary checks, including every answer-index range for 2–6 options. All three embedded JSON blocks parsed; local file links, section references, and the twenty decision records were checked. These checks do not implement or test the parser repairs, semantic normalization, proposed JavaScript validator integration, database functions, or deployed application.

Provider capabilities cited in the relevant sections were checked on 16 November 2026. Pricing, limits, SDK behavior, available regions, and service eligibility must be rechecked before implementation/deployment. Citations support provider facts; the design defaults and workload targets are this document's engineering proposals.

The accompanying JSON Schema is the structural source of truth for imports. Validate the example and negative boundary fixtures against it before accepting changes. For JavaScript implementation, select the JSON Schema 2020-12 validator explicitly and keep type coercion/default insertion disabled. [Ajv schema support](https://ajv.js.org/json-schema.html)

Follow the installed Supabase server-side client guidance for session refresh and verification rather than copying outdated middleware examples. [Supabase SSR integration](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=nextjs)

**Implementation status:** Design and schema artifacts only. Application behavior, service integration, load, accessibility, and disaster recovery remain to be implemented and verified against §14–16.
