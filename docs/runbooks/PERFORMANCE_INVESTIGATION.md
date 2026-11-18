# QA-05 investigation checkpoint — 18 November 2026

## Final full API load result

The `managed-pool` hosted run **passes the API load targets**, with Data API pool four
and no client concurrency limiter. All ten actors remain active for **900.593 seconds**:
**7,270 requests, 750 completed cycles, 130 imports, 750 cross-owner denials,
zero unexpected requests/retries and zero failed scoring/isolation/data-loss assertions**.

| Operation | p50 | p95 | Maximum |
| --- | ---: | ---: | ---: |
| Read | 130 ms | 339 ms | 8,273 ms |
| Practice check | 127 ms | 267 ms | 1,222 ms |
| Submit | 168 ms | 492 ms | 2,805 ms |
| Identical submit retry | 124 ms | 233 ms | 4,552 ms |
| Version save | 203 ms | 3,137 ms | 4,519 ms |

All required read/check/submit p95 limits pass; occasional outliers and the slower
save path remain visible. Initial sign-ins took 289–2,884 ms, recorded separately
and not independently classified as cold starts. Peak connections/active queries
were 13/6, with no lock waits, new deadlocks or temporary spill. End physical database
size was 124,573,363 bytes. The workload shape and retry/error accounting are unchanged.
Private evidence: `.local/load-report-managed-pool.json`. Driver commit `94c94f4`;
deployed application remains `6b98df3`, `dpl_6tQgP4ke5vx3vjUEPXe4TyGQS4fq`, Mumbai.

The load project is paused again and the temporary `M5 managed-pool capacity rerun`
bypass revoked. The platform-required replacement key is retained. Keep the managed
Data API pool at four. This setting is provider configuration, not a SQL migration;
record/reapply it deliberately for future authorized restoration or environments.
The maximum 2 MiB import UI limitation and deferred OPS-07 prerequisites still keep
QA-05 open; do not infer complete M5 readiness from this API result.

Cleanup completed: all 100 marked workload identities and their quizzes, versions,
attempts and answers are removed. The original six baseline Auth identities and two
retained deletion-journal records are preserved. Private state is marked `cleaned`.

The following investigation notes are retained as history; the timed run is finished.

Current accepted source: `f0a3751`; final code CI 44222502354 passes. Full workload
backup 44164344551 passes. Original 100-owner workload is cleaned and the Vercel
load project remains paused. Email testing remains owner-deferred. No paid action,
application quota, timeout relaxation or RLS bypass is authorized.

The owner requested continued technical work after the handoff, with concern about
context/budget use. Work is limited to isolating the performance failure before
another full workload run. Do not repeat the previous provisioning/backup/CI work.

## New measurements

Guarded local diagnostic `.local/profile-api-sql.mjs` targets only development
`sbbkhwkbhnylhnpsriru`. Each run creates ten marked example.invalid verified users,
uses real password sign-in and restricted caller-JWT RPCs, then removes only those
identities and their records. It writes private results to ignored `.local`; never
publish credentials or raw tokens. SQL comparison uses the same caller claims and
restricted role. It is a diagnostic, not QA-05 acceptance.

| Probe | Work | Observed result |
| --- | --- | --- |
| `baseline` | Ten empty accounts, 90 seconds, progress RPC every two seconds | 450 API calls, zero errors, p50 89 ms/p95 160 ms/max 568 ms; 30 SQL comparison calls p95 50 ms |
| `mixed-small` | Ten accounts, one 20-question quiz each, 180 seconds; progress/start/check/submit/identical retry/review per 12-second cycle | 900 API calls, zero errors, aggregate p95 5,794 ms. Progress p95 8,989 ms; start 2,655; check 1,283; submits including retries 1,861; review 314. Score/progress/idempotency assertions pass. SQL comparison p95 56 ms. |

Both completed probes cleaned all ten temporary accounts. The small mixed probe
reproduces the slowdown without Vercel and without the 100-owner/400,000-answer
dataset. This narrows the investigation to the mutation/API/database path; it does
not support speculative application or index changes.

Provider edge logs independently show progress origin p95 8,927 ms in the mixed
window (02:51:55–02:55:15 UTC). Sampled node counter deltas show about **78.3% IO
wait**, versus **2.4%** in the read-only probe. These are counter-window ratios;
the Metrics API caches observations, so they are not exact per-request CPU figures.
The system disk's IO-time counter rises about 134.5 seconds while the second disk
rises about 1.1 seconds. Available RAM falls to about 87–92 MB of reported 426 MB;
system load1 reaches 8.1. Swap/root-volume pressure is a hypothesis to verify with
page-in/out counters; CPU execution saturation or a missing index is not established.

Cumulative pg_stat_statements shows no JIT compilation in the relevant queries and
almost no shared-buffer disk reads or spill. Do not reset those counters or confuse
their lifetime means with a load-window measurement. Post-probe inventory shows
eleven idle PostgREST connections, including the listener. Autovacuum has cleared
attempt/answer dead rows. No schema or service configuration has been changed.

## Next bounded check

**Managed setting verified:** The owner set the development Data API pool to four.
Observed PostgREST sessions fell to four request connections plus its listener.
The `managed-four` probe removed the diagnostic client limiter and completed all
ten actors/900 calls, with zero errors and passing score/progress/idempotency checks.
Progress p95 **487 ms**, start **153 ms**, check **104 ms**, submit/retry **290 ms**,
review **107 ms**; aggregate p95 **289 ms**, maximum **507 ms**. All ten accounts
were cleaned. This is strong evidence for retaining the smaller managed pool;
it does not replace the representative hosted acceptance run.

**Active full verification:** The `managed-pool` seed completed and verified exactly
100 owners, 2,000 quizzes, 4,000 versions, 20,000 completed attempts and 400,000
answers (122,386,099 physical database bytes). The formal hosted run is ACTIVE,
started around 03:36:32 UTC on 18 November, using driver commit `94c94f4` and the
unchanged deployed app. Do not start another copy. Root execution session is 12388;
live aggregate state is `.local/load-progress-managed-pool.json`, final report will
be `.local/load-report-managed-pool.json`. First minute: 507 requests, 50 completed
cycles, zero unexpected requests or failed actors. This is not a final result.
Private fixture state is `.local/load-managed-pool.json`; do not duplicate its seed.
The guarded load runner now accepts an optional fifth fixture label, preserving
previous reports and the cleaned original fixture. Its formal 900-second path
rejects incomplete workload shapes. Syntax and invalid-path guard checks pass.
After seeding completes, run:

```powershell
node --env-file=.env scripts/operations/load-run.mjs sbbkhwkbhnylhnpsriru managed-pool 900 10 managed-pool
```

The protected load project has been resumed with a new temporary bypass saved in
ignored `.local/load-app.env`; deployment/runtime code is unchanged. Main development
remains in maintenance. After the timed test, pause the load project, revoke only the
new bypass noted `M5 managed-pool capacity rerun`, and clean the `managed-pool` fixture.
Retain the platform-required replacement key. Do not repeat export/restore/CI or
provider setup unrelated to these changes. Formal acceptance remains unverified
until that run finishes; preserve the failed original reports.

Run `mixed-four` completed the same ten actors and three-minute mixed scenario,
with four simultaneous diagnostic API requests and queue wait included. All 900
calls and score/progress/idempotency assertions passed. Progress p95 improved from
8,989 to **966 ms**, check to **1,102 ms**, submit/retry to **1,283 ms**, start to
1,658 ms and review to 403 ms. Aggregate p95 was 1,111 ms. This limiter is an
experiment only, not an application implementation or a passing full test. Check
latency still misses one second. All ten marked accounts were cleaned afterward.

During the sampled interval, swap-in increased by **49,557 pages** and swap-out
by **40,108 pages**, with **111,763 major page faults**. This confirms active paging,
while the concurrency comparison supports testing a smaller working set. It does
not prove every delay has a single cause. Metrics caching and separate sequential
runs limit the comparison; a controlled managed-pool test and eventual full workload
rerun remain necessary. All thirty diagnostic identities across three runs are cleaned.

```powershell
node --env-file=.env .local/profile-api-sql.mjs mixed-four mixed-limited
```

Supabase's managed **Data API** `db_pool` setting is separate from Supavisor's pool.
The scoped MCP connection cannot change it; dashboard automation was checked and
is unavailable. PostgREST 14 does not permit changing `db-pool` through SQL/GUC and
it is not reloadable. Do not attempt ALTER ROLE tricks or change the global database
connection limit. If bounded concurrency materially improves latency and swap wait,
prepare a reversible Data API pool-size experiment (for example four, restoring the
previous value afterward if worse), then obtain the necessary account action.

**Completed account action:** The owner saved Data API Pool Size four; the previous
displayed value was not reported. Actual service backend count and the unthrottled
mixed probe confirm the change and improvement. Do not ask for this step again.
This is not Supavisor/database connection pooling and changes no plan or security
grant. The next step is the full verification described above.

References: [PostgREST 14 pool configuration](https://docs.postgrest.org/en/v14/references/configuration.html#db-pool),
[Supabase Data API configuration](https://supabase.com/docs/reference/api/v1-update-postgrest-service-config).

Continue to keep QA-05 unchecked. A later optimized full 100-owner, ten-learner,
15-minute run is required to reassess its latency/error criteria. Preserve all
failed reports and the original 15-second request timeout.
