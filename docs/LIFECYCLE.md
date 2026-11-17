# Progress, deletion, retention and measurement

M4 implements the application and local development/test lifecycle. Production
independent storage, scheduling, alerts and restore proof remain OPS-04/OPS-06
and M5 gates. No production deletion or deployment is established by these tests.

## Learner contracts

`GET /api/v1/progress/summary` returns active saved-quiz count, collection count,
completed-attempt count and the exact arithmetic mean of attempt percentages in
one SQL snapshot. Empty means are null. Displays round only the final value to
one decimal, at most: 1/1 plus 1/9 displays 55.6%. It is not a mastery estimate.
`/progress/recent` has descending `(completed_at,id)` keyset pages, default 20,
maximum 100; summaries contain stored counts and mode/version labels, no questions.
`/collections/{id}/coverage` returns one owned collection's current active-quiz
count and distinct attempted count together. Empty coverage is null; unattempted
nonempty coverage is 0%. Moving carries coverage; editing does not reset it.
Quiz history displays each page chronologically with pinned mode/version labels.
Dates display in the browser timezone; timestamps remain UTC in APIs/storage.

Quiz DELETE requires `{expectedRevision,confirm:true}`, a UUID Idempotency-Key and
caller session; it returns 202 with safe job metadata. `GET /api/v1/deletions/{id}`
is an owner-only quiz-job projection. A matching retry resolves the original job
before revision checks, including after purge. Changed intent conflicts. Marking
deleting, ledger insertion and job creation are atomic. Every content/attempt/
progress path gates active status immediately. Pending quizzes still block empty
collection deletion with DELETION_PENDING. The library can recover this tab's
unconfirmed quiz-delete request after a lost response, using its frozen key/revision.

`POST /api/v1/account/deletion` requires explicit confirmation, a UUID retry key
and the current session's five-minute recent-password proof. The server verifies
the identity/proof before its separate service-only account-request RPC. This RPC
is never granted to learner JWTs. The exclusive account gate marks deleting,
cancels queued mail and writes independent job/ledger rows atomically. The client
signs out, clears reachable private drafts, broadcasts to other tabs and displays
the request confirmation. No claim of completed purge is made at this point.
The same valid proof/key can resolve an uncertain request while Auth still exists.

## Worker and journal

Schedule POST `/api/internal/jobs/maintenance` at least every minute. Use the
distinct `MAINTENANCE_WORKER_SECRET` Bearer credential (at least 32 random
characters), never a learner session. The route ignores caller-selected job IDs.
The local runner is `npm run maintenance:worker`. Each invocation claims at most
eight sequential slices, stops starting work after 12 seconds, and bounds service
requests to three seconds. SQL leases last two minutes. An optional service-only
`jobId` claim scopes operator retry drills; it is not a browser input.

States are pending -> leased -> pending/failed/complete. Failed is retryable with
exponential backoff, capped at one hour; incomplete work is never silently dropped.
Lease tokens and expiry fence every transition, including terminal updates. A
stale worker cannot change a reclaimed or completed job. External journal/Auth
operations occur after the claim transaction commits, never inside SQL transactions.
Account -> sorted collections -> quiz -> attempt is the lock order, with write
rate buckets acquired after resource gates. Account purge holds the exclusive
account gate; normal learner RPCs retain the constrained learner role and RLS.
The narrow private quiz-deletion exception can see deleting rows and owned job
receipts, accepts no caller-selected owner, and returns no deleted content.

Quiz step 0 persists/verifies its journal; step 1 removes at most 100 attempts
(and their at-most-100-question answer sets), then at most 100 versions/receipts
per slice, safely clears the pointer, and finally removes the quiz. Completion is
recorded in that final transaction. Retired create/start keys contain no content
and are protected while the quiz or its tombstone exists. Quiz activity events
remain until normal event retention; historical learner totals disappear at mark.

Account step 0 verifies its independent account tombstone. Step 1 drains quizzes,
collections, events, request/rate/recovery rows and mail payload/metadata in bounded
slices, then removes the profile. Step 2 administratively removes Auth, verifies
the identity is absent and commits step 3/complete. Trusted profile synchronization
and repair consult account tombstones, preventing an old JWT from recreating an
active profile between live-data purge and Auth deletion. Late mail enqueue and
eligibility also consult tombstones. A mail handoff already in flight cannot be
recalled; no cross-service atomic transaction is claimed. Failed Auth removal
leaves enough independent state to retry without reopening access.

Development journal configuration (see `.env.example`):

- DELETION_JOURNAL_ADAPTER=local
- An absolute DELETION_JOURNAL_DIRECTORY outside this repository and DB snapshots
- JOURNAL_KEY_ID and a separate random 32-byte base64 JOURNAL_ENCRYPTION_KEY
- JOURNAL_PREVIOUS_KEYS during rotation, until all retained records are readable

The local adapter writes only AES-256-GCM encrypted records to private files,
syncs file contents, atomically renames and authenticates read-back before returning
a SHA-256 receipt. A tombstone contains only version, stable request ID, kind,
subject UUID and request time. AAD binds the request ID; equivalent key ordering
deduplicates. Existing conflicting/corrupt/unreadable records fail closed. No email,
questions, answers, tokens or plaintext payload file is written. Reopening verifies
the same receipt. Records retain 14 days from persistence and are renewed before
purge if less than eight days remain. Cleanup uses a resumable 100-file sweep;
abandoned encrypted temporary files expire after one day. This is a durable local
process-restart test adapter; production and power-loss/storage-provider guarantees
require the independent receipt integration/drill in OPS-04. Production refuses
the local adapter and has no in-database journal fallback.

No successful workflow dispatch alone may authorize a purge. The future private
storage adapter must verify persisted encrypted bytes/receipt, enforce independent
14-day retention, and support stable retry IDs and restoration completeness. Keep
journal decryption keys separate from outbox keys and available for the full
retention/rotation period. Do not place artifacts/tombstones in Git history.

## Retention and operational checks

The singleton retention job becomes due every 15 minutes. Each table cleanup is
limited to 100 rows per slice; attempt cleanup processes one quiz at a time and
skips a busy account. Backlog requires additional bounded invocations/slices,
not larger unbounded transactions. No account quota or saved-history deletion
policy was introduced.

| Data | Cleanup rule |
|---|---|
| Unfinished attempts | Read/check/submit denied at 24 hours; maintenance marks expired |
| Expired incomplete attempts/answers | Purge seven days after expiry |
| Completed attempts and immutable versions | Survive routine cleanup, until explicit quiz/account deletion |
| Generic request receipts | 24-hour expiry; active quiz-create receipts retain resource lifetime |
| Retired create/start keys | At least 14 days and while corresponding quiz tombstones/purge remain |
| Rate buckets | Their 48-hour expiry |
| Mail ciphertext/recipient/token payload | Erase on send, expiry or cancellation |
| Terminal mail metadata | Seven days after terminal update, through both maintenance and mail workers |
| Mail budget reservations | 24-hour rolling sending window |
| Ended recovery-session gates | Remove when trusted Auth session no longer exists |
| Activity events | 90 days, or account purge |
| Completed deletion jobs/ledger | 14 days after the later of request and completion |
| Pending/failed jobs/ledger | Retain until resolved; investigate failure rather than silently abandon |
| Retention singleton and four operational-status rows | Keep latest non-content status indefinitely; no accumulating history |
| Independent journal | 14 days from verified persistence/renewal |
| Backups / configurable application logs | Seven days; provider log controls may differ |

Monitor last successful/failed maintenance invocation AND oldest incomplete job,
next retry, lease age, attempts and safe error code. A heartbeat alone does not
prove an empty backlog or a completed purge. Investigate persistent failures and
alert before a deletion exceeds the 24-hour target. OPS owns the actual alert
destination and deployed schedule; no external scheduler was silently enabled.
Retry only with the persisted intent/job; never reset deleting to active. Preserve
ledger/jobs when Auth is unavailable. Restore only under maintenance mode, replay
the complete verified independent journal before access, invalidate sessions and
never restore token-bearing mail. If completeness cannot be established, remain
closed. Full Auth-linked restore remains OPS-06.

## Pilot reports

`npm run report:cohort -- YYYY-MM-DD` accepts a Monday, reports Asia/Dhaka
Mondayâ€“Sunday weeks and prints aggregate counts only. It uses the allowlisted
isolated development target; the `quizforge_measurement` RPC is service-only.
Never expose this RPC in learner UI. For SQL tests/operators, `asOf` can select a
past cutoff. Future/infinite cutoffs and windows older than the 90-day event
retention are rejected rather than reported as complete data.

The report includes distinct weekly active completers; registration-cohort
activation (save plus completion in seven days); matched same-session import save
per starting learner; starts/completions matched by account and attempt ID; open
24-hour attempt windows; week-4 return in days 22â€“28 ([signup+21d,signup+28d)); and
a second distinct completion within 14 days for activated learners. Only matured
7/14/28-day cohorts enter each denominator, including original unverified signups.
Partial reporting weeks and immature activation cohorts are explicit. Ratios derive
from the paired returned counts; zero denominators mean no estimate.

Original Auth registration time is mirrored by trusted profile synchronization,
not first sign-in. Import-start is best effort and can be lost or blocked; a save
without that event is not counted as a matched import. Import/attempt matches are
observed through asOf, not invented successful completions. Quiz deletion removes
learner history immediately but retains content-free product events to 90 days;
account purge removes its events/profile, changing historical cohorts. During a
bounded account purge exclusions can appear in successive slices. Reports cover
retained observable activity, with deletion/client-event loss bias, not mastery or
an immutable lifetime census. No third-party analytics or content logging is used.

## Migration and release

Apply additive migrations 026â€“037 before this compatible application and regenerate
DB types. The schema adds only a safe maintenance last-error field and indexes;
historical score/content formats remain unchanged. Applied migrations are immutable;
guard/lock fixes are forward migrations. Review grants/inventory, test fresh replay
and upgrade, and take a verified encrypted pre-release backup before production
rollout. Roll back only to a schema-compatible app. Export/restore must preserve
deleting profile/quiz status, jobs/steps/leases, ledger/receipts and retired keys;
lease recovery must not restore accessibility. External production storage,
secrets, scheduling, alerting, remote CI and a full restore drill remain separate.
