# QA-05 investigation checkpoint — 18 November 2026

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

**Concrete next action:** In the development project's Data API settings, record
the previous Pool Size value (including Auto/blank), set the Data API pool to four,
and save. This is not the Supavisor/database connection-pooling setting and changes
no plan or security grant. If that control is unavailable, do not substitute another
pool setting or create broader credentials. Ask the owner to identify the available
control. After the change, check actual PostgREST backend count and repeat the same
bounded unthrottled mixed probe. Restore the prior value if performance worsens.

References: [PostgREST 14 pool configuration](https://docs.postgrest.org/en/v14/references/configuration.html#db-pool),
[Supabase Data API configuration](https://supabase.com/docs/reference/api/v1-update-postgrest-service-config).

Continue to keep QA-05 unchecked. A later optimized full 100-owner, ten-learner,
15-minute run is required to reassess its latency/error criteria. Preserve all
failed reports and the original 15-second request timeout.
