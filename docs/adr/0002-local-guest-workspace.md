# Local guest study workspace

Status: Accepted by product owner, 18 November 2026.

The owner approved all study features without registration, with collections,
quizzes, unfinished choices, completed results/history and preferences retained
locally for seven days after creation, surviving browser restarts. Successful
registration/sign-in deletes guest data instead of migrating it. Homepage and
sign-in provide explicit Continue as guest entry points.

This is a scoped exception to ARCHITECTURE INV-02, INV-06, INV-07 and INV-14 and
TDD D-10/D-12 for guests only: `/guest` performs validation, answer checking,
scoring and persistence in the browser. Account study routes, verification,
private database RPCs and scoring remain unchanged. Guests do not create
Supabase anonymous identities, database records, activity events or server
drafts. No database migration or new dependency is needed.

The workspace uses one versioned localStorage envelope, validated before use,
with fixed creation timestamps per collection, quiz, attempt, editor draft and
preferences. Edits, visits, checked answers and submission never extend a
deadline. Expired collections' younger quizzes move to a newly created
Recovered quizzes collection while retaining their original quiz deadlines.
Attempts depend on their quiz and disappear when it expires or is deleted;
each attempt also has its own seven-day deadline. Quiz snapshots and title
snapshots preserve historical scoring through editing or moving a quiz.

Cleanup runs on entry, before every transaction, on visibility/storage reads
and every thirty seconds while open. Browsers cannot delete storage on a
deadline while closed: expired data is inaccessible on the next visit and
removed when the workspace is next persisted. This limitation is shown in
settings. Local persistence does not provide a service worker, offline site
loading, cross-device storage or a backup guarantee.

Web Locks serialize synchronous read/modify/write transactions across tabs.
Every mutation rereads storage and checks the original workspace session ID;
cleared sessions cannot recreate deleted data through a stale tab. Storage
events invalidate other tabs on successful AuthForm sign-in/sign-up, token
confirmation and authenticated workspace entry. Failed auth does not delete
work. Clear guest data is also available with explicit confirmation.

Storage failures, invalid/incompatible data, unsupported Web Locks and quota
exhaustion are visible errors. Failed writes do not report success; editor
source and copyable recovery JSON remain available. No credential is stored
in the guest envelope. An eight-MiB envelope bound limits local payload size;
the existing import bounds, schema and restricted Markdown renderer apply.
Guest results are self-study data, editable through browser tools and have no
server-authoritative integrity guarantee.

Rollback: remove guest links and `/guest`, then remove the local key
`quizforge-guest-v1`; existing account data requires no conversion.

Verification: unit tests cover expiry, scoring/locks, immutable history,
concurrency, clearing, validation and quota failures. Desktop/mobile browser
journeys cover import/edit, both modes, reload recovery, local history/progress,
preferences, multi-tab clearing and expiry. Client auth success is mocked in
guest browser acceptance; existing identity integration remains separate.
