# Operational readiness and recovery

Owner: project owner; implementation support: Codex. Updated 2026-11-17.
Scope: OPS-01–08, TDD §§10–13/16.2, ARCHITECTURE §§12–14. This runbook
distinguishes implementation from provider evidence; unchecked launch gates remain
in TASKS. It records a controlled restore, not a production launch.

## Verified environment inventory

| Resource | Observed state |
| --- | --- |
| Supabase | Isolated development project `sbbkhwkbhnylhnpsriru`, Mumbai (`ap-south-1`, verified session-pooler region); PostgreSQL 17.12; 39 applied migrations, 17 forced-RLS application tables |
| Restore target | Separate Free project `rfryfvfotojnjhtxriep`, Singapore, PostgreSQL 17.12; initially empty, now contains the controlled archived-schema/Auth/application restore; desktop/mobile checks pass; no routed traffic. Do not reset or reuse as an empty target. |
| Source | Private `Shown246/QuizForge`; owner confirmed creation; GitHub API read/write verified |
| Vercel | Hobby account; dedicated `quizforge-development`, ID `prj_jlRCYZCYJDqxhE06ZuXcItBFiBl6`; Node 24.x; actual source DB region verified as Mumbai, then function region corrected from `sin1` to `bom1`; READY deployment `dpl_F3CGfoANaCuuShGnWL5YJEp4CA1G`; maintenance/default deployment protection retained |
| Hosted capacity test | Separate protected `quizforge-load-test`, ID `prj_bnYAhQrXSL08LRdoUtEtOY3VYlQD`; Node 24.x, Mumbai `bom1` matching the actual development DB. Synthetic isolated data, no SMTP. This is not the maintenance-protected development deployment or a release candidate. |
| Local runtime | Node 24.18.0/npm 11.15.0; Next 16.4.6; no Docker, per ADR 0001 |
| Export tools | `pg` 8.23.1; age 1.3.2, upstream release archives verified against pinned SHA-256; fflate 0.8.3 for bounded ZIP read-back |
| Mail | Local capture and SMTP TLS/authentication verified; no real test message sent; owner deferred deployed Gmail/inbox tests |
| Backup/journal | Real private journal artifacts and two manual encrypted backup receipts verified; controlled deletion-aware restore passes; owner confirms an independent private-key copy; global journal coverage, whole-account headroom and scheduled execution remain gates |

The Supabase MCP connection is project-scoped; it does not grant project creation
or Auth dashboard configuration. Vercel access initially required team approval;
that approval succeeded. Local Git HTTPS authentication is not configured; use the
GitHub connection for source publication until the owner configures local Git.

Published plan guidance checked 2026-11-17: Supabase Free lists a 500 MB database,
5 GB egress and two active projects; inactivity can pause projects. The Vercel
account reports Hobby. GitHub included compute/storage are account-wide. These
facts do not prove remaining account allowance or permit paid usage. Before
enabling operations, inspect actual billing/usage, set zero-spend controls and
allocate this repository only its unused share. Do not introduce account caps,
delete history or shorten retention.

References: [Supabase pricing](https://supabase.com/pricing),
[Vercel Hobby](https://vercel.com/docs/plans/hobby),
[GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions).

## Configuration and least privilege

The development **Data API** pool is explicitly **four** (separate from Supavisor).
The full 100-owner/ten-learner/15-minute run passes read/check/submit p95 at
339/267/492 ms with zero errors after this setting change. It reduced the previous
swap-pressure slowdown. Preserve this provider setting in environment/recovery
instructions; the logical archive excludes provider configuration. See the
[investigation and exact limits](PERFORMANCE_INVESTIGATION.md). No plan upgrade,
global connection-limit change, RLS relaxation or product admission cap was used.

Use separate projects/secrets for test and production. `.env` is ignored. Copy
names from `.env.example`; never copy production credentials into previews or CI.
The source repository must remain private. Do not include local tool folders,
`.env`, dumps, decryption identities, artifacts or browser traces in commits.

- App: public Supabase URL/publishable key, APP_ORIGIN and existing identity/mail
  configuration. Operational Supabase credentials remain server-only.
- Separate random Bearer secrets: EMAIL_WORKER_SECRET, MAINTENANCE_WORKER_SECRET,
  MONITOR_WORKER_SECRET and BACKUP_WORKER_SECRET. A browser cookie is never enough.
- Journal: DELETION_JOURNAL_ADAPTER=github, JOURNAL_GITHUB_REPOSITORY,
  JOURNAL_GITHUB_REF, JOURNAL_GITHUB_TOKEN and JOURNAL_KEY_ID/ENCRYPTION_KEY. Restrict
  the GitHub credential to the selected private repository's Actions read/write
  and required metadata. No source-content write permission is needed at runtime.
- Backups: BACKUP_PROJECT_REF must explicitly match the connection's project;
  BACKUP_AGE_RECIPIENT is public. Keep BACKUP_AGE_IDENTITY outside this repository
  and all CI/provider environments. Keep an independently recoverable offline copy.
- A production deployment refuses the local journal and capture transport. Missing
  independent storage leaves content unavailable and deletion pending.

## Restricted status and alerts

`npm run ops:status` uses the configured isolated database and the service-only
`quizforge_operations` RPC. `POST /api/internal/jobs/monitor` uses only the separate
monitor Bearer secret and returns private/no-store aggregate status. Learners,
anonymous callers and direct API-table reads cannot access it.

Snapshot fields are counts, ages, heartbeat times and numeric budget observations.
No account UUIDs, emails, question content, choices, tokens or arbitrary errors
are returned. Save/submit/check handlers use Next `after()` for a bounded metric
write after sending the response. Metric failure logs a safe code and cannot
change an already committed result. Counts represent observed HTTP outcomes;
`not_found` combines missing and denied resources and is not proof of an attack.
Daily counters retain seven days; capacity observations are five constant-size rows.

Rules share one source, `operations/domain/alerts.ts`:

- Eligible mail older than five minutes; failed mail; sending warning at 300 of
  the proposed 400/day budget. Verify the actual Gmail account limit before use.
- Backup snapshot cutoff older than 26 hours, absent backup heartbeat, or at least
  three consecutive failures. Upload time does not replace the snapshot cutoff.
- Missing/stale email/maintenance completion heartbeat beyond five minutes, failed
  maintenance, or deletion backlog older than 24 hours.
- Capacity at 70/85/95%; absent or older-than-24-hour provider observations are
  explicitly unknown. Database bytes and mail reservations are measured in SQL;
  transfer, runner and artifact usage must come from current provider dashboards.
- Three observed unavailable save/submit outcomes in the current UTC day.

Record budget observations using service-only `quizforge_operations` operation
`capacity`: `{metric,used,allowance,measuredAt}` plus `operation`. Accepted metrics
are database_bytes, transfer_bytes, artifact_bytes, runner_minutes, mail_messages.
Use measured values and the actual applicable allowance; never manufacture zero
usage. Future, infinite, stale or nonpositive allowances are rejected.

The private `monitor.yml` workflow is an hourly external probe and fails visibly on
all nonempty alert sets, including 70% warnings. This bounds free runner use rather
than starting 96 private runner jobs every day. The five-minute mail threshold is evaluated at each check; it does
not promise notification within five minutes. A separate operator must enable
GitHub Actions failure notifications and perform a synthetic delivery test. No
alert destination or delivered notification is claimed yet. Set application log
retention to seven days where supported; provider logs can have different fixed
retention. Review these differences before publishing privacy wording.

## Encrypted export and upload

1. Run `npm run ops:tools` to install verified age binaries into ignored `.local`.
2. Generate an age identity outside this repository using the pinned age-keygen.
   Transfer the public recipient into configuration. Do not transmit the private
   identity to the app, GitHub, chat or the backup runner.
3. Set BACKUP_PROJECT_REF, BACKUP_AGE_RECIPIENT and BACKUP_MAX_ARCHIVE_BYTES to
   reviewed values. Run `npm run backup:export -- E:/PRIVATE/backup.age`.
4. The export uses one read-only repeatable-read transaction and ordered cursors.
   It captures applied checksummed migrations, columns, roles, ownership, grants,
   forced RLS, policies, constraints, indexes, triggers and functions. An unknown
   application table or new Auth token column fails closed for review.
5. Application rows plus exactly `auth.users` and `auth.identities` are retained.
   Original UUIDs, password hashes, identity linkage, registrations and verification
   times survive. Generated Auth columns are captured for inspection but omitted
   on insert. Auth action tokens, pending address changes, sessions/refresh tokens,
   MFA/flow state, rate/recovery state and all mail payloads are excluded. Expired
   unfinished attempts/answers are omitted; retired start-key evidence preserves
   retry protection. Completed attempts and referenced immutable versions remain.
6. Header, ordered row hashes/counts and trailer manifest stream through gzip into
   age; no plaintext dump file is created. Encryption has a measured size cap.
   Partial fixture exports are labeled and cannot restore a project.
7. The `.age.receipt.json` companion is content-free and explicitly says
   `uploaded:false`. A local archive alone never updates the backup heartbeat.

Configure GitHub repository Actions secret BACKUP_CONFIGURATION (see ADR 0003).
Its explicitly allowlisted dotenv fields are APP_ORIGIN, NEXT_PUBLIC_SUPABASE_URL,
SUPABASE_DB_URL, BACKUP_PROJECT_REF, BACKUP_AGE_RECIPIENT, BACKUP_MAX_ARCHIVE_BYTES,
ARTIFACT_BUDGET_BYTES, BACKUP_WORKER_SECRET, MONITOR_WORKER_SECRET and
VERCEL_AUTOMATION_BYPASS_SECRET. No private age identity or SMTP credential is
accepted. The database uses direct/session pooler port 5432 and verified TLS.
The temporary runner .env is created after dependency installation and erased in
an always-run cleanup. The monitor extracts only its three required fields.
Protected Vercel automation uses headers; no credential appears in URL queries.

`backup.yml` runs manually or at 22:17 UTC (04:17 Dhaka). It uploads only encrypted
files to a seven-day private artifact, downloads and hashes the stored ZIP,
verifies its exact contents and retention, then records the confirmed heartbeat.
Failures produce a failed workflow and failure heartbeat where the app is
reachable. Never treat dispatch, a skipped job or an upload acknowledgement alone
as success. GitHub schedules can be delayed/dropped.

The backup job and hosted database CI job share the
`quizforge-development-database` concurrency group. Fresh-schema tests temporarily
change the isolated database catalog; they must not overlap a consistent export.
Both use `cancel-in-progress: false` and `queue: max`, retaining queued jobs rather
than replacing the one pending slot. Workflow-level backup concurrency also queues
manual/scheduled invocations. Queued time is not a successful snapshot; continue
checking the actual last verified snapshot. [GitHub concurrency semantics](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency).

Manual dispatch is allowed for a bounded proof while schedules remain disabled.
Enable BACKUPS_ENABLED=true only after manual encrypted export, trusted receipt
retrieval, seven-day-plus-journal storage measurement, remaining account compute,
zero-spend policy, operator notification and key recovery checks pass. The capacity
gate conservatively reserves eight maximum-size snapshots plus current artifacts
under 85% of the allocated share. It cannot inspect other repositories' billing;
the allocated share must already subtract their usage. Record real manual AND
scheduled receipts before marking OPS-05 complete.

The monitor has its own MONITORING_ENABLED gate; keep it disabled while its
notification destination or intentionally deferred mail/worker setup is unresolved.
No legacy combined flag enables both schedules. The actual manual monitor
[run 44104921894](https://github.com/Shown246/QuizForge/actions/runs/44104921894)
completed its 14-second job, authenticated to the protected Vercel route, printed
only safe stale-worker/unknown-capacity alert codes and failed its alert step as
intended. Private configuration cleanup succeeded. The owner confirmed receipt of
the GitHub email/notification. A failed job alone is not treated as delivery proof.

On 17 November the owner read account-wide GitHub billing: compute **$0.28 used /
$12 included**, Actions storage **0 GB displayed / 0.5 GB included**. The storage
display is rounded, not a measured zero. This repository separately gates current
artifact bytes plus eight maximum snapshots below 85% of its allocation. After
the representative workload measured 16,771,326 encrypted bytes per archive, the
owner updated BACKUP_CONFIGURATION to a **20 MiB archive maximum** and
**400,000,000-byte artifact allocation**. Seven measured archives use 117,399,282
bytes; eight maximum-size reservations use 167,772,160 bytes, plus current artifacts.
This replaces the original 5 MiB/100,000,000-byte small-fixture configuration.
The measured manual monitor uses one rounded Linux billing minute;
744 hourly probes in a 31-day month would consume about $4.464 of included credit
at the checked $0.006/minute rate, before retries, backups, journal and CI. This is
a measured-runtime estimate, not a reservation or guarantee. Keep headroom, review
account usage daily while piloting and retain the owner's no-payment-method
zero-spend control. Never record the rounded dashboard storage display as an exact
zero in capacity observations. Current run/job/artifact evidence and account usage
must be refreshed before enabling or expanding any schedule.

The owner enabled **BACKUPS_ENABLED=true**. The schedule remains 22:17 UTC /
04:17 Dhaka, seven-day retention. A natural scheduled receipt still needs to be
observed; a manual proof does not satisfy that gate. MONITORING_ENABLED remains
unset while live email/worker readiness is intentionally deferred. Before the
large export and hosted load work, the owner reported Supabase organization
uncached egress **0.033/5 GB**, cached **0/5 GB**. Provider usage can lag; refresh
it after testing. PostgreSQL protocol byte counts exclude TLS/IP overhead and
do not replace the provider's billing meter. See the capacity report for measured
workload data and the conservative monthly projection.

## Independent deletion journal

The app encrypts the minimal tombstone before dispatching `deletion-journal.yml`.
It contains version, stable request UUID, account/quiz UUID, kind and request time.
No message recipient, content, answers or credentials are included. The workflow
stores only `journal.json` inside a 14-day private artifact. Stable-ID concurrency
and existing-artifact checks avoid overwrites and needless duplicate uploads.

The first worker invocation normally records JOURNAL_UNAVAILABLE/pending and
backs off while Actions starts. A later invocation verifies private repository
identity, artifact origin/ref, SHA-256, bounded ZIP contents, AES-GCM AAD, exact
tombstone equality and at least eight days of remaining retention. Only then does
it return `github-v1:artifactId:digest` and allow the existing fenced purge saga.
The worker rechecks storage on subsequent slices. Corruption, conflicting IDs,
missing keys, public/fork storage, incomplete listings and ambiguous responses
block progress. The runtime download never forwards GitHub credentials to the
signed artifact-storage URL. Provider artifact retention performs expiry.

The opt-in synthetic `npm run test:journal-live` verified real dispatch/read-back,
encryption, exact intent, 14-day expiry metadata and stable retries for artifact
14331544854 on 2026-11-17. It changed no account or quiz. The private local handoff
file supplies a repository-scoped fine-grained Actions read/write token; runtime
keys are held separately from outbox keys. No token is pasted in chat or source.
Scheduled lifecycle progress and complete restoration coverage remain gates.
The workflow reads encrypted inputs from its ephemeral event file, avoiding an
environment-variable dump of the payload in logs. Review the repository's
Actions log/artifact retention (at least 14 days for the journal) and document
provider event-metadata retention separately. A list of visible artifacts alone does not prove no newer
deletion record is missing; restoration needs an independently audited coverage
inventory/cutoff before opening access. Do not invent such a receipt.

## Restore drill and maintenance mode

The CLI `npm run backup:inspect -- E:/PRIVATE/backup.age` is deliberately
inspection-only. It requires BACKUP_AGE_IDENTITY and BACKUP_EXPECTED_SHA256 from a
trusted authenticated upload receipt; it checks encryption, manifest, ordered row
counts/hashes, schema format and Auth-token exclusion. It never writes a database.
`restoreRows` is the transactional clean-target loader for the controlled drill;
it is not an unattended recovery command. The [17 November controlled drill](RESTORE_DRILL_2026-11-17.md)
restored original Auth/application data into a genuinely empty separate project,
replayed two newer independently verified tombstones and passed real desktop/mobile
application checks. This completes the export/restore foundation, while global
independent journal coverage and other OPS-06 operating gates remain open.

Required operator sequence:

1. Choose a clean isolated compatible Supabase target; never reset the live source.
   Keep public signup disabled and target credentials unrouted. Set
   MAINTENANCE_MODE=1, deploy that configuration, and disable outgoing mail and
   mutation schedules. The app proxy returns private 503 before session work for
   pages, Auth routes and content-mutation workers. Separately authenticated status
   and backup-metadata routes remain available; they reveal no learner content.
   App maintenance does not disable direct
   Supabase Auth/API access; provider isolation is also required.
2. Retrieve a trusted artifact/receipt, verify hash and decrypt. Review source
   Postgres/tool/Auth signatures and archived migrations. Create the application
   schema from those exact migrations on the compatible managed target, preserving
   Supabase-managed Auth ownership/settings. No managed schema is overwritten.
3. Validate independent journal completeness from the snapshot through a recorded
   recovery cutoff. Retrieve/decrypt/authenticate every relevant artifact, retaining
   prior journal keys. If completeness, an artifact or a key is unavailable, stop
   with access closed. The current code does not supply an audited global coverage
   inventory; this is an explicit OPS-04/06 gate.
4. In one transaction, require empty Auth/application data and matching migrations,
   columns/security catalog. Restore original Auth IDs and identities, replace the
   trusted initial profile projections, then restore application rows. Disable only
   application USER triggers inside this transaction, preserve FK checking, and
   re-enable all triggers before validating/committing. Recheck the entire second
   stream against the verified manifest to detect changed/incomplete input. Drain
   deferred constraint events with `SET CONSTRAINTS ALL IMMEDIATE` before the
   `ALTER TABLE ... ENABLE TRIGGER USER` operations; PostgreSQL otherwise rejects
   the ALTER while FK events are pending. No FK enforcement is disabled.
5. Replay verified account/quiz tombstones before commit. They immediately mark
   restored content deleting and queue durable journal-gated purge work. Recover
   old leased jobs as pending; do not replay email or restore sessions. Reset
   inherited operational heartbeats so old evidence cannot appear current.
6. Validate owner FKs, questions/content hashes, pinned scoring/counts/choices,
   Auth timestamps, forced RLS and enabled triggers. Verify actual fresh sign-in,
   fresh recovery, two-owner denial, pinned review/progress and deletion worker
   completion through the target HTTP/Auth environment. A local SQL check is not
   sign-in/recovery or a full restore drill.
7. Recreate independent secrets/origins/hook/Vault settings deliberately. Because
   sessions/refresh tokens are omitted and the clean target has different keys,
   users must sign in again. Confirm old sessions are rejected. Take a new verified
   backup, enable jobs and switch traffic only after all drill checks pass.

Record snapshot cutoff, replay cutoff, elapsed time, dataset/backup sizes, exact
Postgres/Auth schema/tool versions, samples, failures and operator. Repeat monthly.
The controlled drill records exact cutoff, receipts and measured stage duration;
it proves the tested Auth/application behavior, not global journal completeness,
100-account capacity or a production recovery-time commitment. Its fresh Auth
recovery used a generated token without sending mail; deployed Gmail remains
owner-deferred. Repeat the complete isolated drill monthly during the pilot, using
a freshly created target rather than resetting or overwriting a populated project.

## Failures, releases and rotation

- Mail: inspect aggregate age/state and completed worker heartbeat; check Gmail
  account security/budget and signed-hook configuration privately. Retry through
  the existing leased outbox. Do not print token payloads or replay obsolete mail.
- Deletion: inspect safe job step/error, restore independent storage/Auth access,
  then let bounded backoff retry. Never mark a failed journal request complete or
  remove tombstones to unblock a learner. Account Auth removal remains separately
  verified after workspace purge.
- Backup: locate the last verified receipt and its snapshot cutoff; correct
  credentials/storage/quota and run manually. A failure preserves the prior
  success timestamp. A missing heartbeat/receipt is an incident, not a backup.
- Capacity: optimize bounded queries/indexes/response size, paginate, compress,
  and remove only permitted expired operational data. Preserve saved history, open
  registration, free-only operation and seven-day backups. Escalate an operating
  decision if the complete set cannot fit the actual free allowance.
- Deploy: get a verified pre-release encrypted backup before a production data
  change; apply additive migrations `20261117122013_operational_readiness.sql` and
  `20261117130809_operational_metric_retention.sql`,
  regenerate types, deploy compatible code, smoke-test and monitor. Previous code
  tolerates the new tables/RPC and widened receipt format. Roll back only to a
  compatible app; do not reverse the applied migration or treat backup restoration
  as a routine code rollback.
- Keys: retain old outbox keys until pending mail drains, old journal keys for all
  retained artifacts, and backup identities for every retained archive. Rotate
  worker secrets in both app and Vault/workflows. Revoke the old GitHub token after
  read/write proof with the replacement. Test recovery of the offline backup key.

Before launch, another operator must follow these instructions successfully,
receive a synthetic alert and retrieve a real verified backup. Accessibility,
responsive browser coverage and the 100-account/10-concurrent/15-minute load
measurements remain the separate QA tasks; none are inferred from unit tests.
