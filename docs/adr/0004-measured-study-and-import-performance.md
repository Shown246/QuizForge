# 0004: Reduce repeated study authentication and large-import blocking

Status: Accepted engineering refinement, 2026-11-18.
References: QA-04/05; ARCHITECTURE INV-01/02/05/06/15/16.

The first hosted 15-minute mixed-load run missed latency targets and lost eight
of ten actors to request timeouts. Its 2,290 requests included 22 transport
failures. No scoring, ownership or persisted-result assertion failed, but this
does not constitute a successful ten-concurrent-learner run. Provider observations
showed repeated Auth-user and account RPC lookups before every study RPC. Large
2 MiB source imports also blocked mobile-emulated rendering for several seconds.

Study adapters now verify the caller with the pinned SDK's `auth.getClaims()`
before forwarding that same caller client/JWT to the existing restricted RPC.
Signed subject/role checks, recovery-cookie gating and expected-owner fencing
remain at the HTTP boundary. The RPC transaction remains authoritative for current
verified/active/recovery state, ownership and throttles. No session-cookie decode,
user metadata, operational credential, grant change or alternate authorization
path is introduced. Profile, password reauthentication and account-deletion flows
retain their fresh Auth lookup. Signed claims alone do not establish live account
eligibility; the database check remains mandatory.

This follows the provider's [SSR authentication guidance](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=nextjs).
Asymmetric JWT verification can use cached signing keys; the supported SDK handles
its other signing modes. We do not add our own JWT parser or cache private data.
The test deployment is in Mumbai (`bom1`), matching the actual development database
region (`ap-south-1`). The separate Singapore restore target has no routed traffic.

Imports above 64 KiB use a cancellable module Worker running the same parser and
validator. Only the result matching the current source and repair-acceptance state
can authorize review. Unavailable workers fail closed while retaining the draft.
Large raw/corrected/recovery source is retained in expandable native details;
large clipboard pastes avoid the browser's initial multi-megabyte textarea layout.
Oversize input still preserves the previous source. Ordinary source remains
directly editable, repairs still require acceptance, and no validation limit or
CSP policy changes. Regression journeys cover source retention, newline handling,
focus, repair acceptance, obsolete results and worker failure on desktop/mobile.

The hosted rerun and separate throttled-browser measurements must be recorded in
the capacity report. Improvements are not inferred from local correctness tests.
Rollback restores the prior adapters/UI without a database migration or changing
archive format, saved versions, scores or drafts.
