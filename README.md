# QuizForge

M0 foundation for a private Next.js/Supabase study application. Product/design
contracts live in `docs/`. The workspace screens are navigation shells; account
journeys and quiz/attempt mutations are later milestones.

## Development

Use Node **24.18.0**, npm **11.15.0** and `npm ci`. Dependencies are pinned in
`package.json` and the single `package-lock.json`. Upstream guidance reviewed on
2026-11-17: [Node LTS](https://nodejs.org/en/about/previous-releases),
[Next installation](https://nextjs.org/docs/app/getting-started/installation),
[Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client).
TypeScript 5.9.3 is retained as the established compatible baseline rather than
adopting the new 7.x toolchain during initial scaffolding.
Node 24 hosting support was checked against [Vercel's release guidance](https://vercel.com/changelog/node-js-24-lts-is-now-generally-available-for-builds-and-functions).
Tooling exception: ESLint 9.39.5 is deprecated upstream, but the pinned Next
16.4.6 lint stack's React/import plugins do not declare ESLint 10 support.
Retain that compatible development-only version rather than overriding peer
requirements; upgrade the lint stack when those plugins support ESLint 10.
No runtime package depends on ESLint.

Copy `.env.example` to `.env` and fill it with an **isolated development project**.
Never use production credentials or data. Both `.env` and `.env.local` are ignored;
database scripts read `.env`. Set `SUPABASE_DEV_PROJECT_REF` to explicitly pin
the target (otherwise the configured development API URL is the target allowlist).
Use a session-pooler URI on port 5432 with percent-encoded password characters.
Database scripts require matching project identity and fully verified TLS using
the bundled public Supabase root CA. The CA was obtained over HTTPS from
`https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt`;
SHA-256 fingerprint `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.
See [SSL configuration](https://supabase.com/docs/guides/platform/ssl-enforcement).

```sh
npm ci
node --env-file=.env scripts/check-connection.mjs
npm run db:migrate
npm run db:seed
npm run db:types
npm run dev
```

Stop the app with Ctrl+C. The hosted development database remains running;
there is no Docker or local Supabase service to stop. `db:migrate` is repeatable,
checks migration checksums, and applies new files in transactions under a lock.
Never edit applied migrations. There is deliberately no destructive hosted reset
command. Tests create/clean only synthetic accounts and roll back content fixtures.
The seed command proves the two-owner/unverified fixture lifecycle then cleans up.
Admin-created identities and generated test links do not send real email. Hosted
email capture and deployed Gmail delivery are separate M1/M5 checks.

## Verification

```sh
npm run typecheck
npm run lint
npm run check:boundaries
npm run check:server-only
npm test
npm run db:migrate
npm run test:db
npm run db:types
npm run build
npm run check:browser-secrets
npx playwright install chromium
npm run test:e2e
```

Database tests require migration credentials only for fixture setup, `SET ROLE`,
schema reconstruction and cleanup. Assertions run as real restricted roles with
JWT contexts, plus a real Auth-issued JWT through PostgREST. Independent sessions
exercise rate counters and account locks. Fresh schema reconstruction is rolled
back; repeat migration application checks the upgrade/checksum path. Generated
function inventory records intentional grants. The only exposed M0 learner RPC
is `quizforge_account()`; feature mutations are added in their owning milestones.

The GitHub workflow uses pinned actions and isolated repository Actions secrets
for trusted main-branch database jobs. Pull-request checks receive placeholders
only. Set the repository secret `SUPABASE_DEVELOPMENT_ENV` before running the
database job. Private GitHub Free repositories cannot use deployment-environment
secrets; see [ADR 0003](docs/adr/0003-private-free-actions-secrets.md).

See [architecture](docs/ARCHITECTURE.md), [hosted decision](docs/adr/0001-hosted-development.md),
[hash contract](docs/HASH_CONTRACT.md) and [progress](docs/PROGRESS.md).
# M1 identity, email and collections

See [EMAIL_DEVELOPMENT.md](docs/EMAIL_DEVELOPMENT.md) for the exact hosted Auth
hook/callback setup, Docker-free SMTP capture, worker commands, session/proof
contracts and deployment/rotation instructions. New commands:

```powershell
npm run mail:capture
npm run mail:worker
npm run test:integration
npm run test:identity-browser
```

Standalone capture and integration tests both use local port 2525; run them
separately. The protected CI configuration needs the M1 secrets from `.env.example`.
Real provider-to-hook verification and Gmail delivery are distinct from signed
fixture/capture tests; see [PROGRESS.md](docs/PROGRESS.md) for actual evidence.

# M2 import, authoring and library

Create a collection, then open `/quizzes/new` to prepare/copy an external prompt,
paste JSON, explicitly accept proposed repairs, correct/preview every answer and
save. `/quizzes` and collection pages link to saved quizzes. Detail pages expose
metadata editing; `/quizzes/{id}/edit` edits questions using immutable versions.
Quiz detail pages now start Practice or Exam attempts; see M3 below.

Apply migrations 020-022 with `npm run db:migrate` before deploying the new app,
then regenerate types with `npm run db:types`. They are additive; no stored quiz
content is rewritten. Normal release backup/rollout gates still apply.

Run `npm test`, `npm run test:db`, `npm run test:integration`, and
`npm run test:identity-browser` for the relevant suites. The latter includes the
new desktop/mobile authoring journey. Local tab drafts are best-effort and private
to the owner; unavailable storage is reported. Copy edits before discarding a
conflict draft. An uncertain save retains its exact request for safe retry.
See [PROGRESS.md](docs/PROGRESS.md) for detailed contracts and actual results.

# M3 attempts, player and results

Choose Practice or Exam on a quiz. Each deliberate start/retake creates a new
attempt pinned to the expected current version and title. Practice checks persist
and lock a choice before revealing feedback. Exam choices stay editable locally
until submission. Final submission is scored once by PostgreSQL, including selected
unchecked Practice answers and explicit unanswered entries. Results and per-quiz
history keep the original content, key, title, counts and scoring version.

`/attempts/{id}` is the player, `/attempts/{id}/results` is the completed review,
and `/quizzes/{id}/attempts` is completed history. Unfinished attempts expire after
24 hours; there is no exam timer. Refresh recovery is best-effort in the same tab.
Recovery envelopes contain choices/position and frozen pending submissions, never
player keys, explanations or credentials. Storage failures leave the player usable
in memory. If a request outcome is uncertain, retry that same request or reconcile
with the server. For an expired session, sign in with the same account using the
provided same-origin link in another tab, then return and retry.

Apply ordered additive migrations 023-025 before deploying the M3 app. The new
caller-JWT `quizforge_attempts` RPC owns start/read/check/submit/results/history;
no operational credential implements learner requests. Existing attempt/answer
and event tables remain the source of truth. Start hashes/keys live for the attempt
lifetime; final-answer hashes and outcomes live for the completed attempt lifetime.

Run `npm run test:integration` and `npm run test:identity-browser` alongside the
unit, database, type, lint, boundary and build checks above. The existing CI jobs
automatically discover M3 tests. See [PROGRESS.md](docs/PROGRESS.md) for actual
local verification and the separate remote CI/deployment gates.

# M4 progress, deletion and retention

Dashboard and Progress show persisted completed attempts and the exact average
attempt score. Collection pages show distinct quiz coverage; quiz history labels
modes/versions and shows chronological values. Moves carry coverage, edits retain
it, and deletion removes results from totals immediately.

Quiz detail offers confirmed deletion and an owner-only pending/failed/completed
status page. Settings requires a fresh password confirmation before permanent
account deletion. Purges run in bounded retryable jobs after an independent
encrypted journal receipt; account completion also requires verified Auth removal.
Uncertain quiz-delete requests can be retried from My Quizzes in the same tab.

Apply migrations 026-037, then `npm run db:types`. See
[LIFECYCLE.md](docs/LIFECYCLE.md) for exact states, locks, retention, local journal
configuration, recovery, reporting limitations and production rollout gates.
Configure the separate server-only maintenance/journal settings from `.env.example`
before invoking `npm run maintenance:worker`. The journal directory must be outside
this repository and independent of database snapshots. Production refuses the local
test adapter; verified private storage and deployed scheduling remain M5 work.

```powershell
npm run maintenance:worker
npm run report:cohort -- 2026-11-16
```

The cohort report is restricted, aggregate-only and uses Asia/Dhaka reporting weeks
and matured windows. Tests discover M4 automatically through the existing commands;
no new dependencies, analytics vendor, account cap or alternate scoring policy were
introduced. Actual verification is recorded in [PROGRESS.md](docs/PROGRESS.md).

The import validator is generated ahead of time from the authoritative JSON Schema
with [Ajv standalone generation](https://ajv.js.org/standalone.html), so the production
browser does not need runtime code evaluation. After changing that schema, run
`npm run schema:generate`; `npm test` and `npm run build` verify the generated file
is current. The schema, semantic rules and server/browser validation remain shared.
Stop a stale development server before release browser verification so Playwright
starts the current `npm run start` build and exercises the production CSP.

# M5 operational foundation

The [operations runbook](docs/runbooks/OPERATIONS.md) records the actual environment,
restricted monitoring, private encrypted journal receipts, backup configuration,
retention, secret custody, capacity response and restore gates. Apply the additive
`20261117122013_operational_readiness.sql` and
`20261117130809_operational_metric_retention.sql` migrations and regenerate DB types before
deploying this compatible app. It adds two small content-free operator tables and
one service-only RPC; learner contracts and historical scoring are unchanged.

```powershell
npm run ops:tools
npm run test:backup
npm run ops:status
# After choosing an external private key location and public recipient:
npm run backup:export -- E:/PRIVATE/backup.age
npm run backup:inspect -- E:/PRIVATE/backup.age
```

Export/inspection require the explicit settings documented in `.env.example` and
the runbook. The inspector is read-only. A real controlled clean-target Auth and
application restore now passes, including newer quiz/account deletions and desktop/mobile
checks; see the [drill evidence](docs/runbooks/RESTORE_DRILL_2026-11-17.md) for its
single-use commands and boundaries. `ops:status` intentionally exits nonzero while
backups/worker heartbeats or capacity observations are missing. The optional
MAINTENANCE_MODE=1 gate returns private 503 before app/Auth/worker routes; provider
signup, direct database access and schedules must also be isolated during restore.

The private schedules independently require BACKUPS_ENABLED=true or
MONITORING_ENABLED=true and trusted main, in addition to verified keys/secrets/free-budget headroom. Do not enable them
as proof of a completed operational setup. Actual Gmail delivery, global independent
replay coverage, scheduled execution and remaining free-account/release gates
remain pending. The owner confirmed alert notification delivery. The [representative
load report](docs/runbooks/CAPACITY_2026-11-18.md) records a passing full ten-learner
15-minute API rerun after setting the Data API pool to four: zero errors/defects,
read/check/submit p95 339/267/492 ms. Prior failures, measured backup size and the
maximum-import responsiveness limitation remain documented. Real private backup/journal receipts and
the controlled application restore have evidence; M5 remains incomplete.
