# Implementation progress

## Dark interface refresh — 20 November 2026

FND-09 gives QuizForge a charcoal and mint theme, a landing page with a
Practice example, and consistent navigation, forms, collection and quiz cards,
progress summaries, player choices, and results. Dark mode applies even when
the system preference is light. The presentation uses the existing routes and
study workflows with no new dependencies.

The production build, typecheck, lint, dependency boundaries, browser
credential audit, 53 unit tests, and 10 Playwright tests passed. The browser
suite covers desktop Chromium and Pixel 7 emulation. Additional Chromium checks
found no horizontal overflow on the landing page from 320 to 1440 pixels. The
axe-core WCAG 2.0/2.1 A and AA rules reported no violations on the sampled
landing, sign-in, guest dashboard, authoring, Practice, and results screens.
The signed-in browser suite requires an isolated development backend. The
available local configuration targets production, so the browser checks used
placeholder credentials.

## Local CI preflight

Both Application checks jobs passed locally on Windows using Node 24.18.0 and
npm 11.15.0. The clean application run passed typecheck, lint, dependency and
server-only checks, the production build, the browser credential audit, all 53
unit tests, and all 10 Playwright tests, including the mobile guest Exam.

The isolated development database run passed 16 database checks, 39 integration
tests, and two backup tests. Both migration passes and database type generation
succeeded with no generated type diff. All 20 signed-in browser tests passed
against the development production build. GitHub's Ubuntu run is pending.

## Manual GitHub Actions CI

Application checks now uses `workflow_dispatch` as its only trigger. In GitHub,
open **Actions**, select **Application checks**, choose **Run workflow**, and
select `main` to run the application and database jobs. A manual run on another
branch runs the application job only.

## Guest Exam browser CI fix

The mobile guest journey could check the previous question's already-selected
Option A while Next was still saving the question position. Question two stayed
unanswered, so Submit attempt opened the confirmation dialog and the expected
score never appeared. The test now waits for question two, selects its answer,
and verifies both answers are saved before submitting.

Holding the browser's guest storage lock briefly reproduced the original score
timeout locally. The updated test passed with the same delay, and all 10
Playwright tests passed across desktop Chromium and Pixel 7 emulation.

## Create Quiz to Practice — 18 November 2026

IMP-08 connects Create Quiz to the existing Practice player for signed-in and
guest users. Pasted JSON is validated and safely repaired for comments and
trailing commas. A complete outer Markdown fence is accepted. Unsupported
syntax and invalid quiz data block saving and show errors beside the original
source. The imported title is used by default, with “Imported quiz” as a
fallback. Save and start Practice opens the saved version directly, with
feedback on Check Answer and a full results review after submission.

Signed-in users can retry an uncertain save or Practice start with the same
request key. Once the save returns successfully, retrying starts on that saved
quiz without creating a second copy. Guests save and start in one local
storage transaction. The library still provides editing for saved quizzes.

Verification passed for the production build, typecheck, lint, dependency
boundaries, and all 53 unit tests. Playwright passed six guest and two signed-in
tests across desktop Chromium and Pixel 7 emulation. The signed-in journey
used the isolated development project and exercised lost responses for both
save and start, a reload before retry, answer visibility, scoring, and
editing a saved quiz.

## Guest workspace — 18 November 2026

Completed GUEST-01, the owner's approved full-study guest mode. Homepage and
sign-in links open `/guest`, a separate browser workspace with collection
create/edit/delete and coverage; import repairs, question editing/preview and
quiz metadata/moves/deletion; Practice checks/locks, Exam revision, unanswered
submission confirmation, resume after closing/reloading, historical result
review, arithmetic-mean progress, preferred mode and confirmed data clearing.
Existing parsing/schema, question editor, Markdown, prompt and score formatting
are reused. No new dependency, database migration, anonymous Auth user, study
API request, guest activity event or server-scored guest result is introduced.

One validated localStorage envelope retains creation timestamps per item, with
fixed seven-day deadlines. Editing a quiz keeps its deadline, while attempts pin
independent title/content/version snapshots. Collection expiry moves younger
quizzes to Recovered quizzes without extending their life. Quiz expiry/deletion
also removes associated attempts. Preferences/drafts expire independently.
Cleanup happens before writes and on entry, with thirty-second cleanup while
open. Expired data cannot be used; physical removal while the browser is closed
is impossible and happens on the next persisted visit. This is explained in UI
and [ADR 0002](./adr/0002-local-guest-workspace.md), with the PRD/TDD/architecture
amendments recorded explicitly.

Web Locks serialize tab transactions against the newest envelope. Session
checks prevent cleared tabs from recreating work. Checks include the displayed
question/choice, so another tab's navigation cannot check a different question;
stale changed choices are rejected. Storage events update other tabs. Successful
registration/sign-in, token confirmation and authenticated workspace entry clear
guest data; failed sign-in retains it. Quota/unsupported/corrupt storage and
expired/conflicting resources show actionable errors instead of reporting false
saves. Editor source and copyable JSON remain available after write failures.

Verification against the final production build:

- `npm test`: 52 tests pass in 13 files, including 11 new guest cases covering
  mode behavior, score counts/mean, snapshot/revision safety, expiry boundaries,
  recovered collections, deletion, malformed/draft envelopes, serialized writes,
  clearing/stale-session protection, quota errors and cross-tab check targeting.
- `npm run test:e2e`: all 10 cases pass on desktop Chromium and Pixel 7. Six new
  guest runs cover import/edit, Practice/Exam disclosure and locking, recovery,
  pinned review after editing, exact progress, preferences, tab clearing,
  fixed expiry and successful/failed auth transitions. The complete study
  journey asserts zero `/api/v1/` requests. Four existing public smoke cases
  still pass, including anonymous API denial and navigation/no external requests.
- Guest auth boundary tests mock success/failure HTTP replies, intentionally
  avoiding creation of real accounts or dependence on hosted email. They prove
  client cleanup; no new real-provider auth acceptance is claimed.
- `npm run build`, `npm run typecheck`, `npm run lint` and
  `npm run check:boundaries` pass. `npm run check:browser-secrets` audits 37 final
  browser assets without operational credentials.

Initial browser runs exposed an async controlled-radio reset; selection now
updates immediately while locking storage and rolls back on a failed save.
The suite also needed a narrower alert selector for Next's route announcer,
and a fixture name was changed to avoid shadowing the browser document in a
type-checked assertion. Final results above supersede those failed runs.

No hosted database changes, deployment, commit or PR are claimed. Guest data is
device/browser-local, readable through browser tools and removable by browser
storage eviction; it has no server integrity or backup guarantee. The unchanged
account/hosted integration suite was not rerun for this local-only feature.

## Managed-pool performance result — 18 November 2026

The owner set the development Data API pool to **four**, verified as four request
connections plus its listener. The formal hosted rerun passed on the full verified
100-owner / 2,000-quiz / 4,000-version / 20,000-attempt / 400,000-answer fixture.
In **900.593 seconds**, all ten actors completed **750 cycles and 130 imports**,
making **7,270 requests**, with **zero unexpected requests, retries, lost actors,
or failed scoring/isolation/data-loss assertions**. Read/check/submit p95:
**339/267/492 ms**, meeting the 1s/1s/2s API targets. Identical submit retry p95 is
233 ms. Peak database connections/active queries are 13/6; no lock wait, new deadlock
or temporary spill. These results supersede the failed API load acceptance result;
the older failed reports remain preserved. Rare outliers still occur (read max 8.27s;
version-save p95 3.14s). [Full evidence](runbooks/PERFORMANCE_INVESTIGATION.md).

Only the guarded load driver changed (named fixture selection, strict formal shape,
pool metadata); syntax, lint, invalid-label guard and the actual full run pass.
Application/runtime code is unchanged from the earlier passing CI. QA-05 stays
unchecked because OPS-07 prerequisites remain deferred and the maximum 2 MiB import
responsiveness limitation remains explicit; ordinary 100-question repaint passes.
Live email, first natural scheduled backup, complete recovery/journal coverage and
operator/release gates still prevent declaring M5 complete.

Active QA-05 follow-up: [performance investigation checkpoint](runbooks/PERFORMANCE_INVESTIGATION.md)
records bounded API/SQL probes, cleanup, measured IO wait and the next experiment.
These diagnostics do not complete QA-05 or change the passing handoff/CI evidence.

## Capacity work — 18 November 2026

**Final verification:** Both jobs in [CI run 44222502354](https://github.com/Shown246/QuizForge/actions/runs/44222502354)
pass against `8d574fec211394bc5b61ff1da9e986626a885373` after workload cleanup,
including application checks, database boundaries/integration, encrypted export,
generated types, production build and desktop/mobile identity journeys. The final
handoff commit changes documentation only. QA-04 and OPS-03 are complete; M5 remains
incomplete because load targets fail, live email is owner-deferred, natural backup
execution is unobserved, and global journal/recovery and operator gates remain.

**Handoff update:** Full-workload private backup [44164344551](https://github.com/Shown246/QuizForge/actions/runs/44164344551)
passes on source `8d574fec211394bc5b61ff1da9e986626a885373`. Artifact 14365277061
contains 17,423,200 ciphertext bytes, snapshot 2026-11-17 20:00:37.979 UTC,
expires 24 November 20:03:18 UTC. Stored ZIP/cipher hashes, decryption, 39 migrations
and all counts pass, including 2,000 quizzes, 4,086 versions, 20,729 attempts and
414,500 answers. Confirmed heartbeat and runner cleanup pass. Metadata verified
on its first read; the earlier generic verification failure's cause is unproven.
This is a capacity fixture archive, not a production recovery point or another
clean-target restore. First natural scheduled execution still needs evidence.

QA-04 is complete: guarded isolated generation verified 100 synthetic owners,
2,000 quizzes, 4,000 versions, 20,000 completed attempts and 400,000 answers.
Actual hosted mixed scenarios assert scores/progress, immutable review, response
disclosure, same-submit retry and cross-owner denial. See the [capacity report](runbooks/CAPACITY_2026-11-18.md)
for commands, failed measurements and limits. QA-05 remains in progress and its
OPS-07 prerequisite still includes the owner's explicitly deferred live email.

The initial 900-second run missed all latency targets and lost eight actors;
it is not accepted as ten-concurrent evidence. Changes reduce redundant study
authentication requests while keeping caller JWTs and authoritative restricted
database gates, move the test app to Mumbai beside the actual source database,
and move large imports to the existing parser in a cancellable Worker. A separate
protected test deployment at commit `6b98df31446e076fb15727deadacfa7337f1931f`
(`dpl_6tQgP4ke5vx3vjUEPXe4TyGQS4fq`, `bom1`) completed its rerun. All ten actors
survived 900 seconds, completing 481 cycles and 83 version imports with zero failed
score/isolation/data-loss assertions. **The gate still fails:** 80/4,745 unexpected
requests (1.686%); p95 read/check/submit **5,929/2,415/7,936 ms**. Retries retain
the same request and every timeout/503 stays counted. Fifty-five pressure samples
show no new deadlock/spill, but up to three lock waiters. Provider-origin delays
and a high-load/swap resource sample are documented without asserting one cause.
The test project is now paused; its original bypass is revoked. Vercel requires
one replacement automation key to remain configured on this paused project.
Main's compatible development deployment remains in maintenance mode. [ADR 0004](adr/0004-measured-study-and-import-performance.md)
records the trust boundary and evidence behind these refinements.

Hosted Pixel 7 emulation with 4x CPU throttling measures ordinary 100-question
input-to-paint **115–239 ms**, validation ready **145–342 ms**. Exact 2 MiB source
still takes **4,612–5,277 ms** to paint and **4,709–9,895 ms** to finish validation.
Oversize draft retention, obsolete result rejection and worker-unavailable draft
retention pass. This is Chromium emulation, not an actual phone measurement.

The full-workload local compact-text backup measures **16,771,326 encrypted
bytes**, **97,176,425 PostgreSQL protocol bytes** and **89.371 seconds**; decryption,
manifest hashes and counts pass. Seven measured archives use **117,399,282 bytes**.
The 31-day protocol projection is about **3.012 GB**, excluding transport overhead
and other traffic. The prior expanded-wire projection exceeded 5 GB/month and is
superseded. Version-1 archive contents/reader and precise timestamps are preserved;
real-Postgres text-value/cursor-boundary tests pass. Local decryption is not a
private uploaded receipt or a new full-target restore.

The owner enabled BACKUPS_ENABLED=true and updated BACKUP_CONFIGURATION to the
measured **20 MiB/archive maximum** and **400,000,000-byte storage allocation**.
MONITORING_ENABLED remains unset. First natural scheduled execution still needs
evidence; seven-day retention and no-payment-method zero-spend policy remain.
Before large tests, owner-reported Supabase uncached egress was **0.033/5 GB**,
cached **0/5 GB**. Refresh the provider meter after tests rather than infer billing
from response-body or PostgreSQL protocol bytes.

Latest local regression: 41 unit tests, 39 database integration tests and all
20 desktop/mobile identity journeys pass after the authentication changes. The
extended authoring journey also passes desktop/mobile after the final large-paste
newline/focus/retention change. Typecheck, lint, dependency boundaries and production
build pass; both real encrypted-export/wire-parity checks pass. Hosted performance
acceptance remains unmet. Source/runtime checkpoint `6b98df3` is published; the
queued-backup/workflow refinement and measured evidence are published at `56be604`.
Database CI and backups now share a non-canceling `queue: max` concurrency group;
the real representative backup waits behind database checks, avoiding catalog/export
overlap. Private archive read-back is now complete. All 100 marked load identities
and their quizzes/attempts/answers have been removed and zero remaining fixture rows
verified; two retained deletion-journal records remain. Final manual CI runs against
the unchanged source revision after cleanup. Earlier status statements below are historical.

Development deployment `dpl_F3CGfoANaCuuShGnWL5YJEp4CA1G` is READY in Mumbai,
matching the actual source DB. Actual protected HTTP preflight confirms learner
MAINTENANCE 503/private-no-store, unauthenticated operator 401 and authenticated
aggregate readiness alerts. The load-generated ATTEMPT_SUBMIT_FAILURES alert is
visible; expected deferred-email/unknown-capacity alerts remain. No SMTP or private
backup identity was uploaded and registration remains closed.

## Current M5 evidence — 17 November 2026

Owner: Codex. Operational foundations are implemented and locally verified;
**M5 is not complete**. Supabase MCP matches the isolated development project.
The owner created private `Shown246/QuizForge` and approved Vercel team access.
A dedicated Hobby `quizforge-development` project is configured for Node 24.x
and `sin1`, with default deployment protection retained. Source and actual clean
CI are verified at commit `119e3346b084e469aba3599fc6c534cefe71292c`; Git tree
`ff42a1da4b5bb8fabee642d6a4ed8c27fdf86e6d` matches local source bytes exactly.
Earlier sections are historical.

Latest verified published baseline: `585f31ea6d2118e4747ac23166817cc1655a2cc6`,
Git tree `9b70f32ffcfdd3609ff018de8fbd55c4fccd268a`; both jobs in
[run 44097563186](https://github.com/Shown246/QuizForge/actions/runs/44097563186)
pass. The compatible protected development deployment is
`dpl_F5ZuFc86D8oojaE833RdVzEaaGTh`. Live preflight verified maintenance 503,
unauthenticated operator 401 and real authenticated aggregate status.

**Restore update:** OPS-03 is complete. Actual manual encrypted backup runs
[44098558421](https://github.com/Shown246/QuizForge/actions/runs/44098558421) and
[44101609406](https://github.com/Shown246/QuizForge/actions/runs/44101609406)
pass private storage/read-back/retention/heartbeat checks and local decryption.
The representative second archive (63,848 bytes, snapshot 14:18:46.470 UTC) restored
39 exact migrations and original Auth/application records into separate empty Free
project `rfryfvfotojnjhtxriep`, PostgreSQL 17.12. Three deliberate owners, five
versions and five completed attempts cover pinned review, exact scores/progress,
fresh sign-in/Auth recovery, owner isolation, old-session rejection and two newer
independent account/quiz deletions. Both real target purges complete. The successful
restore/Auth stage took 35.681 seconds, excluding setup/failed attempt/browser work;
this is not a production RTO. Desktop Chrome and Pixel 7 tests both pass against an
independent target production build; its 27 browser assets contain no operational
credentials. The loopback-only server is stopped afterward.

The drill caught PostgreSQL 55006 (pending deferred FK events before trigger ALTER).
The schema/data transaction rolled back without leaving a partial target. The
loader now checks/drains deferred constraints before re-enabling application
triggers. The corrected full real drill and encrypted-export regression pass
(latest separate fixture archive 58,386 bytes). Lint/typecheck pass. Publication
and browser scans now also cover private restore keys/passwords/fixture tokens;
ignored isolated builds are excluded from lint. No applied migration changed.
See [exact drill evidence](runbooks/RESTORE_DRILL_2026-11-17.md) for receipts,
single-use commands and limits. Global journal completeness, delivered Gmail,
scheduled execution/free-account headroom and remaining launch gates are still
unverified; M5 is not complete. The following original implementation notes are
superseded where this update supplies later live evidence.

The owner subsequently confirmed an independent age-key copy and account-wide
GitHub billing ($0.28/$12 included compute; storage displayed 0/0.5 GB, rounded).
The real protected monitor [run 44104921894](https://github.com/Shown246/QuizForge/actions/runs/44104921894)
correctly fails on known stale-worker/unknown-capacity readiness alerts; setup,
machine authentication and private cleanup pass. Its job took 14 seconds; the
latest real backup job took 58 seconds. The owner confirms the GitHub failure
email/notification arrived. These measurements support the initial bounded Free
schedule allocation; account-wide usage still needs ongoing review. Backup and
monitor now have separate enable variables so owner-deferred email setup does
not cause hourly readiness notifications when daily backups are enabled.

- Migration `20261117122013_operational_readiness.sql` passed a rolled-back
  migration/service-role snapshot check, then applied to the isolated hosted
  database. Types regenerated: 17 private tables. Two new forced-RLS tables hold
  seven-day safe outcome counters and five constant-size budget observations.
  Forward migration `20261117130809_operational_metric_retention.sql` also expires
  counters through scheduled retention during idle periods, retaining seven UTC
  dates; the earlier applied migration was not rewritten.
  The aggregate RPC is service-only; real-role tests deny learners and direct
  service-role table access. The function/grant inventory is regenerated.
- Pinned pg 8.23.1/age 1.3.2 export one repeatable-read snapshot with checksummed
  migrations, Auth columns and actual security/constraint/index/trigger/function
  definitions. Ordered cursors stream directly through gzip/encryption, without
  plaintext dump files. Sessions/mail/rate/recovery/action-token state and expired
  drafts are excluded; history and retired start-key protection remain.
- `npm run test:backup`: a real-Postgres synthetic encrypted export/read-back
  test passes. A fixture archive measured **58,300 bytes**, not a capacity workload.
  It covers original IDs, pinned history, Unicode, token/expired-row exclusion,
  retry protection, manifest/hash checks, corruption/truncation and cleanup.
  This is **not a clean-target Auth-linked restore**. The CLI is inspection-only;
  the transactional loader, independent coverage proof and full drill remain gated.
- The GitHub journal adapter encrypts before dispatch and requires later immutable
  artifact download, SHA-256/AES-GCM verification, exact intent and retention before
  returning a purge receipt. Dispatch alone fails closed. fflate 0.8.3 is pinned
  for bounded ZIP read-back; install audit found zero issues. Contract tests cover
  public storage, conflicting intent and credential-free storage redirects.
  A real opt-in synthetic proof passed at 13:27:52 UTC: artifact **14331544854**,
  digest `3200a3f9a51400eb933be8f15c39bbbd43155eba094891e17a69ed70b164f2bf`,
  authenticated expiry **2026-12-01 13:27:31.823 UTC**. Repeated persist returns the
  same receipt. No account/quiz was changed. Complete independent restoration
  coverage, operational scheduling and task prerequisites remain gates.
- Save/check/submit handlers log safe outcomes/request IDs/durations and use the
  pinned Next `after()` API for bounded post-response counters. Maintenance mode
  closes learner/Auth/content-mutation HTTP routes before session IO; provider
  isolation is additionally required. Separately authenticated aggregate status
  and backup metadata remain available during an incident. Status/backup routes
  use distinct machine credentials and protected automation headers.
- Alerts share one source: five-minute mail age, 26-hour backup cutoff, failed/stale
  workers, deletion delay, unavailable writes and 70/85/95% capacity. Missing usage
  is unknown. `npm run ops:status` correctly exits **1** for unconfigured backup,
  stale workers and unknown budgets; this is an unmet live readiness gate.
- Private backup/journal workflows implement seven/14-day retention. Backup bytes
  are downloaded/verified before success is recorded. Backup/monitor schedules
  remain disabled pending real operating inputs. Trusted-main repository secrets
  replace unsupported private Free environment secrets (ADR 0003). No paid feature,
  public storage, registration cap or history/retention reduction was introduced.
- Checks pass: **41 unit tests**, **39 integration tests**, **16 database boundary
  and fresh-schema checks**, **4 public browser smoke tests**, and **20 desktop/mobile
  identity/authoring/attempt/progress/deletion journeys**. Typecheck, lint, dependency
  boundaries and production build pass. Browser-secret audit: **27 assets**, no
  operational credentials. The synthetic export was rerun after catalog expansion.
- First remote run `44088715498` and development deployment
  `dpl_CUuWi1Ha1VCA4SoWhDk9D4Zk3kus` failed because Windows source transport
  decoded UTF-8 incorrectly. No successful remote verification is claimed from
  them. Publication framing is corrected to ASCII-safe JSON, with an independently
  computed full Git tree hash required to match the API before updating main.
- Both jobs in [clean GitHub run 44090196628](https://github.com/Shown246/QuizForge/actions/runs/44090196628)
  pass, including hosted integration, fresh schema/type replay, encrypted-export
  checks and all 20 identity browser journeys. This closes FND-08, DB-06 and the
  remaining CI prerequisite of MAIL-05; it does not prove deployed Gmail.
- Development deployment `dpl_FjDtYzocSXFWjg2CTyvtyqQVZFQx` built successfully,
  serving `https://quizforge-development-showns-projects.vercel.app`. Authenticated
  MCP fetch verifies the intended private/no-store MAINTENANCE 503, security
  headers and Retry-After. Operator configuration updates require a new compatible
  deployment; this protected development project is not open registration.
- Gmail TLS/authentication verified locally without sending mail. The owner
  explicitly left live email testing pending. No SMTP credentials were uploaded.
  The owner confirms no saved GitHub payment method, so usage beyond included
  quotas is blocked. Whole-account storage/compute headroom is still unmeasured.
- A persistent age identity is generated outside the repository under the owner's
  private user profile; only its public recipient is in local setup configuration.
  It was not uploaded. The owner subsequently confirmed an independent copy; the
  local identity worked in the real restore. Recovery from the independent copy
  has not been separately tested.
- [Runbook](runbooks/OPERATIONS.md), ADR 0002/0003, README, architecture, environment
  example and TASKS record the exact recovery/rotation/retention behavior and gates.
  Provider advisories identify the intentional restricted learner-RPC SECURITY
  DEFINER boundary; no broad privilege change was made. The separate Auth password
  protection advisory remains a deployment review item without a paid upgrade.

Still required: designated-recipient deployed Gmail (owner-deferred); production
origins/bot controls; scheduled backup execution; account-wide
storage and runner measurements; independent-copy recovery; delivered alerts; complete
global deletion-journal recovery coverage and the remaining OPS-06 prerequisites; measured
100-account/10-concurrent/15-minute capacity, accessibility and operator walkthrough.
No M5 task is checked complete merely because its code or runbook exists.

Current M1 status (2026-11-17): real hosted signup/resend/recovery now pass end to end. Fifteen of sixteen M1 tasks are complete. MAIL-05 remains unchecked only for its FND-08 actual GitHub CI prerequisite; this directory has no Git repository/remote. Earlier setup blockers below are historical.

Current implementation status (2026-11-17): M2, M3 and M4 are implemented and
locally verified. M4 evidence and production-browser regression corrections are
recorded at the end of this document. M5 external readiness and remote CI remain
separate gates; local journal tests are not production storage/restore proof.

## M0 — 2026-11-17

Owner: Codex. Implementation and local verification finished. Remote CI execution
is pending repository/environment setup; FND-08 and dependent DB-06 remain
unchecked until that acceptance evidence exists. M1 implementation/evidence is
recorded below; M2+ journeys remain unimplemented.

The owner selected isolated hosted Supabase without Docker. See
[ADR 0001](adr/0001-hosted-development.md). The app runs locally; PostgreSQL
17.12 and Auth run in the dedicated development project. Credentials remain in
ignored `.env`. TLS verifies the Supabase public root CA and server hostname.
Ten ordered migrations are applied; repeat application is a no-op.

| Task | Implementation / evidence |
|---|---|
| FND-01 | Node 24.18.0/npm 11.15.0; exact dependency pins/lockfile; primary runtime/SSR guidance in README. TypeScript 5.9.3 and ESLint 9 compatibility exception documented. |
| FND-02 | App Router, strict TS, CSS Modules, feature/shared/server boundaries; clean install, typecheck, lint and build pass. Landing rendered in Chromium. |
| FND-03 | Hosted config, target-checked TLS migrations. Seed creates two verified owners and one unverified identity, cleans up without email. Transactional fresh schema rebuild passes. |
| FND-04 | Vitest, real DB/JWT/independent-connection tests, desktop/mobile Playwright. Failures return nonzero. |
| FND-05 | Public allowlist, caller SSR/browser factories, restricted operational client, typed adapter. Missing-config, real JWT and browser-secret checks pass. |
| FND-06 | Bounded body parsing, origins, request IDs, safe errors, Retry-After/no-store, CSP/security headers and allowlisted logging. Unit and anonymous browser API checks pass. |
| FND-07 | Landing/import explanation, navigation shells, labelled controls/radios, native dialog/focus and status patterns. Semantic tests and desktop/mobile keyboard/width checks pass. |
| FND-08 | Pinned-action CI and exact README commands written; equivalent commands pass locally. Pending actual clean GitHub runner execution after repository/protected environment setup. |
| CON-01 | Ajv 2020, semantic/Unicode/normalized-option rules, exact canonical byte boundary and bounded stable-path issues. Example and positive/negative fixtures pass. |
| CON-02 | Token-aware wrappers/repairs, duplicate keys, source offsets, acceptance requirement, depth/byte limits; malformed/truncated inputs fail. |
| CON-03 | HASH_CONTRACT.md; actual TypeScript serializer/digest compared with SQL using shared Unicode/request/content fixtures. Hash versioning and parity pass. |
| CON-04 | Shared restricted Markdown renderer, no active links/HTML/media, neutral missing explanation, Bangla/code preservation. Render and no-external-request checks pass. |
| DB-01 | NOLOGIN roles, forced RLS, trusted Auth sync/repair, account/deletion gates. Anonymous/unverified/deleting/self-verification and original-registration checks pass. |
| DB-02 | Persistent create/start uniqueness, 24-hour deduplication, hashes, atomic throttles, ordered lock primitives. Independent sessions prove matching replay deduplication, payload conflict, throttle sharing and deletion exclusion. |
| DB-03 | Composite-owner FKs, deferred pointer, immutable validated versions and indexes. Ownership, atomic first version, immutability and SQL validation pass. |
| DB-04 | Pinned attempts/answers, count/lifecycle/snapshot constraints, membership/index/correctness triggers, allowlisted events and history indexes. Ownership, invalid answers, checked locks, counts and event checks pass. |
| DB-05 | Encrypted outbox without Auth FK, durable jobs/ledger/status, complete lease checks and indexes. Learner denial, invalid leases/events and independent enqueue checks pass. |
| DB-06 | 13-table types, function inventory, two-owner actual-JWT/RLS suite, checksum replay and fresh schema reconstruction pass locally. Pending FND-08's actual clean runner acceptance. |

Final local evidence:

- `npm ci --offline=false`: clean install passed; audit reported zero vulnerabilities.
- `npm test`: **17 passed** across five files.
- `npm run test:db`: **16 passed** against hosted PostgreSQL/Auth; disposable accounts cleaned up.
- `npm run typecheck`, `npm run lint`, `npm run check:boundaries`: passed.
- `npm run check:server-only`: Next.js rejected an operational import from a client component; temporary route removed.
- `npm run build`: production build passed after the negative-test route was removed.
- `npm run check:browser-secrets`: **11 browser assets** audited; no operational credentials found.
- `npm run test:e2e`: **4 passed**, desktop/mobile navigation/keyboard/width and anonymous API/no-store.
- `npm run db:migrate`, `npm run db:seed`, `npm run db:types`: passed, including repeat migrations and synthetic fixture cleanup.

This directory has no Git repository/remote, so the workflow has not run on
GitHub. Configure the protected `development` environment's
`SUPABASE_DEVELOPMENT_ENV` secret with isolated settings before running it.
Untrusted pull requests receive no database secrets. Deployed email, production
capacity/backups and product journeys remain in later milestones.

## M1 — 2026-11-17

Owner: Codex. Identity, email and collections code is implemented. The next gate
is owner configuration of hosted Supabase Auth hook/callback settings, followed
by real signup/resend/recovery through the tunnel and local SMTP capture. This
is not yet a completed M1 acceptance run. FND-08/DB-06 and MAIL-05 also retain
their actual GitHub runner prerequisite. No Git repository/remote is configured.

Nineteen ordered migrations are now applied (nine additive M1 migrations), with
fifteen forced-RLS private tables and generated RPC/table types. No applied M0
migration was rewritten. New recovery-session and send-reservation storage is
ephemeral; purge/retention/export responsibilities are documented in architecture
and EMAIL_DEVELOPMENT. SMTP capture and a local polling worker were started;
the worker's authenticated HTTP invocation and database heartbeat succeeded.
The supplied public tunnel reaches the hook; unsigned requests return 403.
The dashboard signing secret has not yet been matched to the app.

| Task | Implementation / evidence / remaining gate |
|---|---|
| AUTH-01 | Authoritative getUser plus caller-JWT account projection/repair; protected services/pages/API, verified/active gates; M0 real-role/JWT regression suite passes. |
| AUTH-02 | Accessible email/password forms, generic errors, 60-second cooldown, optional supported Turnstile widget/token integration; actual public signup after hook setup remains pending. |
| AUTH-03 | Fragment-based token landing removes the fragment, consumes only explicit POST Continue, fixed redirects/no-referrer/no third-party token scripts; single-use generated signup tokens pass desktop/mobile checks; AUTH-02 integrated acceptance pending. |
| AUTH-04 | Account-scoped draft namespace/invalidation event, BroadcastChannel/storage sign-out, owner binding and same-owner expiry guidance; two-tab cleanup passes; identity prerequisites pending. |
| AUTH-05 | Generic recovery requests, session-only database gate and signed five-minute reset proof, password update then sign-out; real generated recovery token/reset passes desktop/mobile checks; provider request-to-hook journey pending. |
| AUTH-06 | Verified dashboard/settings/navigation, trusted email/registration context, sign-out/recovery/deletion guidance; desktop/mobile verified workspace passes; identity prerequisites pending. |
| AUTH-07 | Ephemeral same-owner password proof, five-minute signature/user/session binding, server deletion verifier and consequence contract; forged/stale/foreign/missing proof unit cases pass; identity prerequisites pending. No purge implemented. |
| MAIL-01 | AES-256-GCM/key IDs/rotation support/AAD, escaped fixed callback templates, signed event digest and durable enqueue; encrypted DB payload, deduplication, changed replay and enqueue failure checks pass. |
| MAIL-02 | Bounded raw Standard Webhooks signature/timestamp verification, signup/resend mapping and recovery allowlist, awaited commit; forged/stale/unsupported/mutated input checks pass; AUTH-03/provider activation pending. |
| MAIL-03 | Gmail Nodemailer adapter and separately authenticated local SMTP worker, two concurrent sends, ten-second deadline/two-minute leases; SMTP capture, competing claims, stale fencing and accepted-send crash/retry pass. |
| MAIL-04 | Three attempts with one/five-minute backoff, visibility wait, obsolescence/expiry/payload erasure, atomic rolling 400 budget/warning and bounded backlog, heartbeat and versioned Cron/Vault instructions; real DB/SMTP fault checks pass. Deployed schedule/provider evidence remains OPS. |
| MAIL-05 | Signed fixture-to-real-queue-to-SMTP suite and local scheduler implemented; actual hosted signup/resend/recovery through configured hook and FND-08 clean CI run remain pending. |
| COL-01 | JWT restricted create/patch, strict HTTP/SQL envelopes, Unicode limits, persistent create keys and 24-hour original receipts, revision/conflict checks; matching concurrent create and stale/foreign/invalid/replay cases pass. |
| COL-02 | Deterministic created-time/UUID cursor pages (max 50), owner-only details/counts, bounded quiz metadata projection without question JSON/keys; paging, owner equivalence and disclosure checks pass. |
| COL-03 | Create/list/detail/edit forms, counts/empty states, create-quiz links, preserved failed drafts and conflict guidance; desktop/mobile journey passes; AUTH-06 prerequisite acceptance pending. |
| COL-04 | Explicit confirmation, revision/key deletion, bodyless 204, locked membership guard/FK; retry, active/deleting membership and concurrent create-versus-delete checks pass; COL-03 prerequisite acceptance pending. |

Actual local checks:

- `npm test`: **23 passed** in seven files.
- `npm run test:db`: **16 passed**, including real JWTs/roles and all nineteen migrations rebuilt transactionally.
- `npm run test:integration`: **12 passed**, including real SQL/SMTP, concurrency, retries, budget and terminal erasure.
- `npm run test:identity-browser`: **6 passed**, desktop/mobile login, collections, explicit verification, recovery and cross-tab sign-out. Synthetic browser identities cleaned (remaining count zero).
- `npm run test:e2e`: **4 passed**, public keyboard/mobile navigation and anonymous API privacy.
- `npm run typecheck`, `npm run lint`, `npm run check:boundaries`: passed.
- `npm run check:server-only`: deliberate client import rejected; temporary route removed.
- `npm run build`: production build passed.
- `npm run check:browser-secrets`: **17 assets**, no configured server credentials found.
- Dependency installations reported zero vulnerabilities; exact pins and lockfile retained.

See [EMAIL_DEVELOPMENT.md](EMAIL_DEVELOPMENT.md) for the exact next dashboard
values, capture/worker commands, secrets, rotation and operational boundaries.
No real Gmail mail, production setup, external alerts or GitHub CI success is
claimed. The `.env` signing secret initially generated for local fixtures must
be replaced with the actual dashboard value before hosted hook acceptance.

### Hosted hook activation follow-up ? 2026-11-17

The owner reported dashboard configuration complete. Signed local preflight to both localhost and the public tunnel returned 422 for an authentic unsupported action, confirming the running app accepts the signing secret from the current .env. Actual public signup verification is blocked by Supabase `429 over_email_send_rate_limit`; no recent provider hook queue event was observed. Disposable probe identities were cleaned up, with no recent orphan queue records. This does not establish that Supabase has the same secret or the correct enabled hook URL. `npm run test:hosted-email` now reproduces the real signup/resend/recovery/capture/browser acceptance path, with a 65-second resend cooldown, safe stage-only output and fixture/capture cleanup. Next: confirm the Send Email hook is enabled and raise the isolated development project?s email-sending limit sufficiently for the three-event test, then rerun. M1 acceptance remains pending.

### Hosted Auth acceptance passed - 2026-11-17

After the development rate limit was updated, the live SSR signup exposed a token-validation defect: real Supabase hooks include the `pkce_` flow prefix, whereas admin-generated fixture hashes did not. Fixed the shared email-token validator and the opt-in capture parser to preserve/accept that prefix through hook enqueue and explicit verification. A signed-hook regression proves the encrypted payload retains the prefix and rejects unsupported forms. No database migration was needed.

`npm run test:hosted-email` now passes all three actual provider events: public signup -> signed public tunnel hook -> encrypted SQL queue -> local SMTP capture; resend after the provider cooldown -> captured link -> explicit Continue -> verified workspace; recovery -> captured link -> reset -> fresh password sign-in. Existing/nonexisting recovery responses match. Removing the recovery browser marker still returns 403 through the database session gate. The suite erased its queue payloads and cleaned its synthetic account and captured mail.

Post-fix checks: `npm test` 24 passed; typecheck and lint passed; production build passed; browser-secret audit passed over 17 assets; import boundaries passed. `npm run test:identity-browser` 6 passed on desktop/mobile, now also including rejected/accepted actual password reauthentication, HttpOnly proof issuance, preservation of the original active session, and cross-tab sign-out. Previously verified unchanged SQL/SMTP fault and migration suites remain recorded above.

AUTH-01 through AUTH-07, MAIL-01 through MAIL-04 and COL-01 through COL-04 are complete. MAIL-05 local/hosted behavior passes but its FND-08 actual GitHub runner prerequisite remains unmet. No Git repository/remote exists in this workspace. Real Gmail inbox delivery, deployed bot/edge controls, alerting and production schedules remain their existing OPS gates.

## M2 import, authoring and library - 2026-11-17

IMP-01 through IMP-07 and QUIZ-01 through QUIZ-07 are implemented and locally
verified. The real import path supports prompt/example copying with a keyboard
fallback, bounded editable source, explicit comment/trailing-comma repair review,
source-positioned validation with bounded issues and total counts, and a reusable
safe Markdown question editor. Temporary option IDs preserve answer identity on
reordering; deleting the correct option requires an explicit replacement.

Owner-scoped, versioned, bounded sessionStorage envelopes retain source, accepted
repairs, editor fields, revision/base version, import attribution and pending save
requests. Storage failures keep work in memory with a recovery warning. Unsaved
navigation prompts and copy/discard/reload paths retain useful work on conflicts.
Uncertain saves freeze their payload and retain the original UUID for retries.
Metadata editing has its own draft and retry state. Imported topic/difficulty
are saved on creation; later metadata and content saves are separate actions.

`quizforge_quizzes(jsonb)` is the caller-JWT restricted learner RPC for create,
metadata patch, immutable version save, safe paginated library/detail, intentional
owner-only editor content and best-effort import-start measurement. SQL validates
canonical content independently, locks account -> ordered collections -> quiz,
revalidates membership, and commits version/pointer/event changes atomically.
Matching creates replay the original outcome for the resource lifetime, including
after later edits/moves. Matching edits replay before mutable revision/version
checks for 24 hours. Unchanged content does not increment version or revision.
Fresh version question IDs keep historical attempt content pinned. Lists/details
project no question bodies or answer keys; editor reads intentionally include keys.

Forward migrations applied to the isolated hosted development database:

- `202611170020_quiz_authoring.sql`: RPC, stable creation paging index and nullable
  `activity_events.import_session_id`. Attribution is a UUID column outside event
  content attributes; save events remain authoritative and atomic. Missing client
  events do not prevent saving. Client sessions rotate after 30 idle minutes.
- `202611170021_deferred_quiz_guard.sql`: fixes the existing deferred pointer
  trigger, which failed at authenticated commit despite succeeding inside the
  RPC. Its security definer owner is the restricted learner, with RLS retained.
- `202611170022_authoring_error_guards.sql`: content-free deleting-resource create
  key guard and safe fractional-number rejection in request canonicalization.

No applied migration was rewritten. Database types were regenerated. Creation
receipts use `request_deduplication` with operation `quiz-create` and infinity expiry;
maintenance must retain those while the quiz exists, then remove them during quiz
purge/account cleanup. Edit receipts keep the existing 24-hour expiry. No new
private content table or secret was introduced. Existing backup/export treatment
for quizzes, versions and events remains; event exports must preserve the new
nullable attribution column. Retry receipts remain operational data. Deploy these
three ordered migrations before application code; rollback only to a schema-
compatible application. Production backup/deployment remains an operations gate.

Actual passing verification:

- `npm run db:migrate` and `npm run db:types`: forward migrations applied and
  generated types refreshed. The database suite also rebuilt all ordered migrations
  transactionally from an empty application schema.
- `npm test`: 8 files, 27 tests. New checks cover option identity/removal, repair
  acceptance, bounded duplicate-key totals, worked example, account isolation and
  malformed/quota/unavailable storage.
- `npm run test:integration`: 2 files, 17 tests. M2 proves real JWT-role ownership,
  safe DTO disclosure, create/edit replay and conflicts, immutable historical
  versions/title snapshots, fresh question IDs, identical-content no-op, atomic
  rollback after version writes, fractional-index rejection, content-free event
  deduplication, concurrent creates/content edits, and move versus empty deletion.
- `npm run test:db`: all 16 checks pass, including restricted RPC allowlist, forced
  RLS, direct-table denial, separate-connection locks/throttles and fresh-schema
  replay. The allowlist now explicitly includes the new learner RPC.
- `node --env-file=.env node_modules/@playwright/test/cli.js test --config
  playwright.identity.config.ts authoring.spec.ts`: 2 journeys passed on Chromium
  desktop and Pixel 7. Actual local app and hosted database cover prompt limit and
  clipboard fallback, invalid duplicate keys, fenced repairs/explicit acceptance,
  Bangla/code/missing explanations, correct-option replacement, refresh recovery,
  deliberately lost committed save response/retry, metadata rename, stale editor
  conflict retention/reload, successful version save, collection/library visibility,
  3 MiB HTTP and 2 MiB source limits, storage failure and mobile overflow.
  The existing protected CI identity-browser job discovers this file automatically.
- `npm run typecheck`, `npm run lint`, `npm run build` and
  `npm run check:boundaries`: pass. `npm run check:browser-secrets` audited
  all 20 final browser assets without operational credentials. A final
  `npm run db:migrate` was a successful no-op, confirming migration checksums.

Browser tests exposed and corrected unstable textarea label matching; explicit
accessible names now stay stable as controlled values change. Earlier failed
browser/build runs were corrected and rerun; they are not counted as passing
acceptance. Browser verification used the existing local development server;
production compilation passed independently. No external AI or remote imported
assets are used. No remote GitHub CI run or production deployment is claimed:
this workspace still has no Git repository/remote. At the M2 handoff, Practice/Exam
controls remained disabled; the M3 implementation below enables them.


## M3 attempts, player and results - 2026-11-17

ATT-01 through ATT-06 and PLAY-01 through PLAY-08 are implemented and locally
verified. Quiz detail and completed review start deliberate Practice/Exam retakes
against the expected current version. Persistent start keys/hashes prevent duplicate
starts after response loss, and matching replays retain their original pinned
version/title even after authoring changes. A new stale start returns QUIZ_UPDATED
and requires reviewing/reloading the current quiz. Server timestamps define the
24-hour unfinished lifetime; no countdown or timed-exam feature was added.

The restricted caller-JWT `quizforge_attempts(jsonb)` RPC owns start, safe read,
Practice check, final submission, completed results and completed quiz history.
It uses existing attempts, attempt_answers and activity_events tables, forced RLS,
and account -> collection -> quiz -> attempt -> answers locks. Membership is
revalidated after locks. One start/completion event commits with its operation;
attributes contain mode only. Operational credentials are used only by test
fixture setup/cleanup, never by learner services.

Safe player questions positively project only ID, position, text and options.
Practice checked feedback is separate and appears only after a persisted check;
a same-choice retry returns its original feedback/time and a different choice
returns ANSWER_LOCKED. Exam check requests are rejected and neither its API nor
its server-rendered Player props include Practice feedback state. Tests inspect
actual JSON and HTML/RSC for premature keys, explanations and correctness fields.
Direct-table grants remain denied; unavailable/foreign resources return the same
404 and active/verified account gates apply independently inside the RPC.

Final submission validates exactly one entry per pinned question with explicit
nulls, rejects duplicate/foreign/missing IDs, invalid indexes/types and unknown
fields, orders answers canonically and hashes them on the server. Checked choices
must match persisted locks. Null selections require explicit confirmation and
selected unchecked Practice choices score normally. Answers, integer counts,
scoring version 1, hash, completed status/time and one completion event commit
atomically. Completed identical retries resolve before unfinished expiry; changed
payloads cannot replace a result. Reads/reviews use persisted counts and the pinned
content/key/title, without rescoring or loading current questions as history.

The shared player supports radio selection/clearing, previous/next/jump, explicit
status/current-total, keyboard focus, unanswered confirmation/cancel and safe
Markdown/code/Bangla rendering. Practice feedback permanently locks its checked
choice; Exam stays editable until submission begins. Pending submissions freeze
an exact full answer list, are persisted before sending where storage permits,
and are resolved by unchanged retry or an authoritative read. Pending check/start
failures never show phantom success. Stale tabs reconcile server locks/completion.

Versioned, owner/attempt/version-scoped recovery stores only choices, position,
update time and frozen pending submission. Server state is fetched on refresh
before local recovery; checked locks win, incompatible/corrupt data is discarded,
and completed/expired/unavailable recovery is cleared. Quota/unavailable storage
leaves the player usable in memory with a notice. Existing cross-tab identity
invalidation clears the same namespace. Actual session loss is tested by clearing
browser cookies, signing the same account in another tab, then retrying the same
pending action. No credential, feedback key or explanation is cached in player
recovery, and no cross-device unfinished-resume list or cloud autosave was added.

Completed review shows snapshot title, mode, pinned/scoring version, browser-local
completion date, stored counts and percentage (at most one decimal), all questions,
chosen/correct options and explanations, plus library/quiz/history/retake controls.
The five-question example gives 2 correct, 1 incorrect, 2 unanswered and 40%.
Completed quiz history uses descending completion timestamp and UUID, default 20,
maximum 100, with stable cursor pagination across modes/versions. Summary queries
load version labels and persisted counts without full question JSON.

Forward migrations applied only to the isolated hosted development database:

- `202611170023_attempt_operations.sql`: positive projections, restricted learner
  RPC, private boolean start-key availability guard and explicit grants.
- `202611170024_attempt_cursor_guard.sql`: real integration tests caught SQL JSON
  operator precedence in cursor validation. The additive fix groups extraction
  explicitly; the already-applied migration was preserved unchanged.
- `202611170025_attempt_summary_version.sql`: pinned version labels in summaries
  without reading question bodies. Database types were regenerated.

No new table, dependency, operational secret or scoring policy was introduced.
Deploy these ordered additive migrations before the compatible app; production
backup/rollout remains its existing operations gate. Backups/restores must preserve
attempt version/title snapshots, persistent start keys/hashes, final submission
hashes, answer locks/timestamps, integer counts/scoring version and authoritative
events. M4 still owns expired unfinished-attempt purging and quiz/account deletion
execution. Completed history must not be expired by the 24-hour unfinished rule.

Actual passing verification:

- `npm run db:migrate`: migrations 023-025 applied; subsequent application was a
  successful no-op/checksum verification. `npm run db:types` regenerated types.
- `npm test`: 9 files, 30 tests. Player reducer/ordered-null payloads, frozen
  submission, server-lock reconciliation, incompatible recovery and score display
  are covered. Shared storage now removes and distinguishes corrupt entries from
  an unavailable backend; the authoring regression asserts that behavior.
- `npm run test:integration`: 3 files, 26 tests, including 9 M3 tests with real
  authenticated JWT-role calls. Coverage includes start/version replay, exact safe
  projections, Practice locks, Exam denial, pinned historical outcome, input
  rejection, null confirmation, unchecked scoring, answer hash parity, pagination,
  foreign/unverified/deleting/expired gates, rolled-back checks/completion/events,
  same/different check races, check-vs-submit, same/different submits, duplicate
  start serialization, and committed replay after response loss and 24 hours.
  Concurrent cases use separate committed connections. Only synthetic fixtures
  are administratively aged to exercise historical expiry behavior.
- `npm run test:db`: all 16 checks pass after migration 025, including the extended
  public RPC allowlist, restricted roles/grants, forced RLS, direct-table denial,
  owner constraints, account locks/throttles, and transactional reconstruction of
  the entire application schema from all ordered migrations.
- `npm run test:identity-browser`: all 14 journeys pass on desktop Chromium and
  Pixel 7, including the 6 new M3 runs plus all M1/M2 regressions. M3 covers both
  modes, navigation/revision, Practice stale-tab lock reconciliation, unanswered
  cancellation/completion, refresh, deliberately lost committed start/check/submit
  responses, failed pre-commit checks, actual session loss/same-account sign-in,
  two-tab completion, future starts after key/title edits, pinned review through
  edits during/after the attempt, fresh-context historical access, storage failure,
  corrupt recovery, expiry/deleting gates, mobile overflow and private no-store
  JSON/HTML/RSC disclosure. A fresh browser context verifies Asia/Dhaka date output.
  An existing confirmation-link regression exposed an immediate second-navigation
  race; it now waits for the dashboard heading/load before replaying its link.
  The earlier failed run is not counted as passing acceptance.
- A final focused `attempts.spec.ts --grep 'Exam allows'` run passes both desktop
  and mobile after omitting the empty Practice feedback prop from Exam RSC.
- `npm run test:e2e`: all 4 public desktop/mobile smoke checks pass.
- `npm run lint`, `npm run check:boundaries` and `npm run build`: pass, with the
  final optimized build typecheck covering the added routes/client islands.
  Standalone `npm run typecheck` also passed. The final
  `npm run check:browser-secrets` audited 24 browser assets without operational
  credentials.

Existing protected CI jobs discover the new integration and browser files
without a skipped gate. Browser verification reused the existing local development
server; optimized production compilation was verified independently. No remote
GitHub runner success, production migration or deployed-service acceptance is
claimed; this workspace still has no Git repository/remote. FND-08/MAIL-05 and
M4/M5 operational gates retain their existing status.

## M4 — 2026-11-17

Owner: Codex. Progress, deletion and retention are implemented following the
existing architecture, caller-JWT learner boundaries, operational-role separation,
immutable scoring/history and independent-journal gate. No product decision,
dependency version, provider, account cap or scoring/import format was changed.
See [LIFECYCLE.md](LIFECYCLE.md) for the runnable contracts and operational defaults.

| Tasks | Implemented behavior and acceptance evidence |
|---|---|
| PROG-01 | Restricted progress RPC and summary/recent/coverage HTTP services. Related counts and exact arithmetic means share a SQL snapshot; active quiz filters apply immediately. Null/zero semantics, stable keyset pagination, 1/1 plus 1/9 = 55.6%, moves, retakes and owner isolation pass real-role tests. |
| PROG-02 | Dashboard and Progress show canonical saved/collection/completion counts, exact average, persisted recent review links and useful empty/loading/error states. Dynamic private projections and existing mutation refreshes avoid shared caching or fabricated completion. |
| PROG-03 | Quiz history shows chronological page values, mode/version labels and pinned review links; one attempt has no invented trend. Collections show distinct attempted/current counts and null/zero coverage. Production desktop/mobile verifies edits and moves retain/move coverage. |
| PROG-04 | Service-only aggregate report and parameterized CLI use original registration times, unverified signups, Dhaka weeks, matured 7/14/28-day windows, matched import sessions and attempt IDs, open windows and distinct users. Synthetic dated cohorts reproduce all denominators. Deletion/90-day retention and missing-client-event bias are documented. |
| LIFE-01 | Separate machine-secret maintenance route, single atomic SKIP LOCKED claims, two-minute fenced leases, bounded slices/timeouts, exponential retry/backoff, safe errors and heartbeat. Separate connections prove only one overlapping claimant; stale tokens cannot journal, purge or overwrite completion. |
| LIFE-02 | UUID-only encrypted tombstones, stable request IDs, authenticated receipt/read-back and durable local adapter outside the repository/hosted DB. Reopening/reordered identical intent deduplicates; conflicting, corrupt or missing storage fails closed. Fourteen-day retention/renewal, key separation and independent production receipt contract are documented. |
| LIFE-03 | Revision/key/confirmation quiz DELETE atomically marks deleting and creates ledger/job, returning 202. Owner-only safe job reads persist after purge. Reads, starts, checks, submits and progress hide the resource immediately; retries/conflicts, unverified/foreign denial and start/submit/move races pass. |
| LIFE-04 | Journal-gated bounded answer/attempt/version/receipt purge, safe pointer clearing, retained create/start UUID keys and transactionally accurate completion. A 102-attempt fixture drains in slices without losing referenced versions early. Rollback, expired-lease recovery and collection DELETION_PENDING/FK behavior pass. |
| LIFE-05 | Recent same-session password proof and confirmation precede exclusive account mark/job/mail cancellation. Workspace/profile removal and administrative Auth deletion remain separate retryable steps. A real hosted synthetic identity survives simulated journal/Auth failure, cannot repair its removed profile, then is administratively removed and absence verified before completion. Late mail enqueue is cancelled by the tombstone. |
| LIFE-06 | Bounded 15-minute retention job enforces 24-hour expiry, seven-day post-expiry draft/answer removal, expired generic receipts/rates, token erasure, terminal mail/recovery cleanup, 90-day events and eligible 14-day jobs/tombstones. Completed retries and pinned versions survive. Failed jobs and protected retired keys remain; constant-size residual status retention is explicit. Mail-worker cleanup follows the same bounded terminal-metadata rule. |
| LIFE-07 | Keyboard-native quiz/account confirmation, cancel/Escape/focus restoration, recent reauthentication, pending/failed/complete status and privacy wording. Lost quiz-delete replies survive navigation via library retry controls. Account deletion clears reachable drafts, blocks late writes, bypasses invalidated unload guards and signs stale tabs out. Source tabs retain their intended confirmation redirect. |

Migrations 026–037 were applied only to the isolated hosted development project.
Applied SQL was never rewritten. Forward fixes address hosted Auth-grant behavior,
operator helper grants, immediate lease constraints, table-specific retention
predicates and a real move/delete rate-bucket lock inversion found by tests.
The final fresh-schema replay exercises the entire ordered sequence. Existing
content/results are unchanged; the only new column is safe maintenance last_error,
alongside indexes/functions/grants. Generated types still cover 15 private tables.

The implementation preserves resource-lifetime create/start keys and retires them
without content during purge. Deletion jobs/ledger survive profile/Auth removal;
repair/sync and mail eligibility consult tombstones during that gap. Normal quiz,
attempt and progress requests still use caller JWTs and restricted learner RPCs;
only the narrow lifecycle exceptions and service-only worker/report operations use
operational authority. Every private table still forces RLS and API roles have no
direct-table access. No new browser credential or private content log was added.

Production verification exposed an older import-page issue: runtime Ajv schema
compilation required code evaluation prohibited by the production CSP. The same
trusted schema/options now generate a checked-in standalone validator shared by
server/browser semantic callers. `schema:check` guards drift in test/build, including
cross-platform line endings. The existing import/repair/authoring journey passes
under production CSP, without weakening that policy or changing validation rules.
See [Ajv's standalone guidance](https://ajv.js.org/standalone.html). No new dependency
was installed. A stale long-running development server also hid an updated named
start conflict; final browser acceptance starts a fresh production build instead.
The existing signup/recovery fixture cleanup now removes Dashboard read-rate rows
before profiles; the two failed-run synthetic identities were explicitly removed.

Actual verification:

- `npm test`: 34 tests pass across 10 files, including schema bounds/Unicode/hash
  regressions, encrypted journal replay/tamper/retention and late-write fencing.
- `npm run test:integration`: 35 tests pass across M1–M4. The nine M4 cases use real
  roles, committed independent connections, actual PostgREST/error mapping, bounded
  purge/retention fixtures, rollback and a real administrative Auth removal. Worker
  tests scope claims to their synthetic job; no unrelated job is processed.
- `npm run test:db`: all 16 checks pass, including current public-RPC allowlists,
  forced RLS, role/grant audits and a transactional fresh replay through migration
  037. `npm run db:migrate` is a checksum-verified no-op after application, and
  `npm run db:types` regenerated the 15-table inventory.
- `npm run test:identity-browser`: all 20 desktop Chromium/Pixel 7 journeys pass
  against a fresh optimized production server. This includes the six new M4 runs
  plus all M1–M3 journeys, disclosure checks and actual session recovery. An explicit
  response-header check confirms production CSP omits unsafe-eval. Earlier stale
  development/CSP/fixture failures are not counted as passing acceptance. Browser
  job-status tests drive synthetic metadata transitions; journal durability and real
  external Auth execution are independently verified in unit/integration tests.
- A restricted `npm run report:cohort -- 2026-11-16` invocation succeeds and prints
  only aggregate counts, explicitly marking the incomplete week/immature cohorts.
- `npm run check:server-only` proves the compiler rejects an operational module
  imported into a client component; its temporary probe was removed. The following
  clean `npm run build`, standalone `npm run typecheck`, `npm run lint` and
  `npm run check:boundaries` all pass. `npm run check:browser-secrets` audits all
  27 final browser assets without operational credentials, including the expanded
  maintenance/journal secret allowlist.
- `npm run test:e2e`: all four public desktop/mobile smoke journeys pass against
  the final production build. A final focused account-deletion run passes desktop
  and mobile after the owner-specific late-write fence, including a selected
  unfinished attempt in the stale tab. These repeat two existing journeys; they
  are not counted as additional distinct browser cases. Temporary cleanup scripts
  are absent. The local development server is restarted fresh after verification.

Production rollout has not occurred. The local adapter intentionally refuses
production; OPS-04 must supply verified independent private storage, and M5 must
configure/test schedules, alerts, encrypted backups and complete journal replay in
a restore drill. Local file/process-restart evidence does not prove provider or
power-loss durability. `.env` credentials were not printed or replaced. No remote
CI/PR/commit is claimed because this directory has no Git repository/remote.
