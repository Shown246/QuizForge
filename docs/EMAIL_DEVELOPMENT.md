# Identity and email development

Development uses the isolated hosted Supabase project and local Next.js app.
No Docker or Gmail credentials are required for capture tests. Never enable a
development hook against the production project.

## Supabase settings

Keep `APP_ORIGIN=http://localhost:3000` in `.env`. In Authentication â†’ URL
Configuration set Site URL to `http://localhost:3000` and add this exact Redirect
URL (no wildcard): `http://localhost:3000/auth/confirm`.

Keep the Email provider and Confirm email enabled. Set the email OTP lifetime to
3,600 seconds. Disable Auth notification email actions that this application does
not support; the hook accepts only signup (including resend) and recovery.

In Authentication â†’ Auth Hooks add a Send Email HTTPS hook:

`https://kodak-concentrations-tone-freelance.trycloudflare.com/api/internal/auth-email`

Generate a signing secret in the dashboard and replace `AUTH_EMAIL_HOOK_SECRET`
in ignored `.env` with its complete `v1,whsec_â€¦` value. The initial local value is
random and supports signed development fixtures; it must match the dashboard for
actual Supabase hook calls. Restart the app after changing it. Enable the hook
only when the app and tunnel are running. The hook replaces built-in Auth mail;
turn it off when ending tunnel testing. A restarted Quick Tunnel can have a new
hostname; update the hook URL accordingly. Callback origin remains localhost.

Start three terminals in the repository:

```powershell
npm run dev
```

```powershell
npm run mail:capture
```

```powershell
npm run mail:worker
```

Keep `cloudflared tunnel --url http://localhost:3000` running separately. SMTP
capture listens only on `127.0.0.1:2525`. It writes development messages to ignored
`.local/mail/*.eml` without printing recipients or token links. Open a captured
message locally and follow its localhost link. GET presents Continue without
consuming the token. The token is in a URL fragment, which is removed after
hydration; it never appears in an HTTP query. Do not share captured messages.

## Verification commands

`npm test` covers contracts, proof expiry/binding, encryption, signed-hook
rejection and commit-before-success. `npm run test:db` checks real roles and a
transactional fresh migration reconstruction. `npm run test:integration` uses
synthetic hosted Auth accounts, signed fixture hooks, actual encrypted SQL queue
and an in-process SMTP capture on port 2525. Stop standalone capture first to
avoid a port conflict. Tests remove their synthetic data and never send Gmail.

`npm run test:identity-browser` uses synthetic hosted Auth users and generated
single-use links without outbound email. It runs desktop/mobile sign-in,
collections, explicit verification, recovery/reset and cross-tab sign-out.
Authentication test traces/videos/screenshots are disabled to avoid recording
credentials. These tests do not prove that hosted Auth invokes the configured
hook: that requires signup/resend/recovery through the running tunnel after the
dashboard is configured. Real Gmail inbox delivery remains OPS-02.

## Security and operation contracts

All learner entry points call authoritative `getUser()` and the JWT-scoped
account gate. Protected page redirects do not replace service/RPC checks.
Recovery sessions are recorded in private `recovery_sessions`; they cannot use
learner RPCs even after removing the recovery cookie. Reset requires a signed,
user/session-bound five-minute proof and ends with sign-out. A new password
sign-in creates a fresh session. The recovery marker persists after proof expiry
until sign-in/reset/sign-out, so a fresh recovery link is required after expiry.

Deletion reauthentication uses a separate ephemeral password sign-in client,
checks the same owner, revokes that probe session and signs a five-minute proof
bound to the original session. `requireRecentReauthentication()` verifies that
proof server-side. LIFE-01 must also validate expected account, explicit
destructive confirmation and request key, then consume the proof cookie. M1 does
not expose a purge endpoint. Neither a browser boolean nor a client timestamp is
proof. Future owner-scoped drafts use `draftKey()` and listen for
`quizforge:invalidate`; sign-out and account changes clear reachable tab state.
Same-account reauthentication preserves pending drafts. Collection mutations send
the originating owner header to prevent transferring a pending form after an
account switch.

Supabase resends emit `email_action_type=signup`. Signed events use raw bytes,
five-minute signature tolerance and event-ID/SHA-256 replay identity. Only the
configured callback is used, ignoring supplied redirects. AES-256-GCM authenticates
encrypted message payload and event/digest AAD. Enqueue commits before success,
without requiring a committed Auth user. The queue is bounded at 400 pending or
leased jobs. Auth visibility lag retries without consuming a send attempt.

Workers claim at most two messages per invocation (within the maximum ten), with
two-minute leases, two concurrent sends and ten-second deadlines. Three send
attempts maximum, retry delays one then five minutes. Do not send within five
minutes of expiry. Prepared sends reserve one of 400 rolling 24-hour slots;
the response warns at 300. Reservations also count uncertain SMTP outcomes.
SMTP success means acceptance, not inbox delivery. A crash after acceptance may
cause a duplicate; retries keep the same message ID and token. Lease fencing
prevents a stale worker finalizing another worker's claim.

Success, cancellation, expiry and terminal failure erase encrypted payload/key
metadata. Content-free terminal rows are removed after seven days when the
worker runs, reservations after 24 hours. LIFE retention must also clean ended
recovery sessions (after checking trusted Auth session existence), and account
purge must delete its recovery-session rows before profiles. Recovery sessions,
send reservations and token-bearing queues are ephemeral and excluded from
backups. No Auth session/token export is introduced here.

## Deployment and rotation

Deployment explicitly sets `EMAIL_TRANSPORT=gmail`, `SMTP_USER` and
`SMTP_APP_PASSWORD`. Nodemailer uses Gmail port 465 with certificate-verified TLS;
sender is the authenticated Gmail account. Production bot protection uses
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the matching secret in Supabase Auth. Only
signup/sign-in/resend/recovery forms load Turnstile, never token landing pages.
Provider/edge per-address and per-IP limits remain a deployment verification gate.

For a stable deployment, enable Cron/pg_net and create Vault secrets
`quizforge_app_origin` (HTTPS origin) and `quizforge_email_worker_secret` (matching
`EMAIL_WORKER_SECRET`). Review and apply `supabase/schedules/email.sql` once.
Inspect Cron and pg_net outcomes; the database `operational_status.email_worker`
records successful invocations and safe failure counts. Alert setup/backlog older
than five minutes is OPS work; no external alert delivery is claimed here.

To rotate encryption, move the old key into `OUTBOX_PREVIOUS_KEYS` (JSON map of
key ID to base64 key), set a fresh active ID/key, and retain old decryption keys
until no pending/leased row uses them. Keep keys distinct from backups and session
proof keys. Rotate worker secret in both Vault and app configuration. Rotate hook
secret in both Supabase and app configuration during a controlled test window.
Rotating SESSION_PROOF_SECRET invalidates outstanding reset/reauth proofs; users
request fresh links or reauthenticate. Never log secrets, tokens, bodies, email
addresses or SMTP exceptions. Restore with mail disabled and discard old jobs.

References: [Supabase Send Email hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook),
[SSR client](https://supabase.com/docs/guides/auth/server-side/creating-a-client),
[scheduled functions/Vault](https://supabase.com/docs/guides/functions/schedule-functions),
[Nodemailer SMTP](https://nodemailer.com/smtp),
[Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

## Real hosted verification

After enabling the Send Email hook, check Authentication ? Rate Limits. The development email-sending limit must permit at least three sends for signup/resend/recovery (for example 10 per hour during isolated testing). A saturated limit returns `429 over_email_send_rate_limit` before the hook can enqueue. Keep the 60-second resend cooldown. Run `npm run test:hosted-email` with the app, tunnel and standalone capture running. It waits 65 seconds before resend, uses a disposable reserved-domain account, follows the captured links in a real browser, verifies recovery database gating and cleans its identity/queue/capture files. It logs only stage names. This is separate from the fixture-based integration suite and is opt-in, not an automatic production email test.

Hosted verification passed on 2026-11-17 after configuring the hook and development sending budget. Supabase SSR email tokens can contain a `pkce_` prefix. The shared token validator, encrypted messages, worker eligibility and `verifyOtp` preserve the complete hash; do not strip this prefix. The real opt-in suite covers signup, resend after cooldown, recovery, explicit Continue, password reset/new sign-in, generic existing/nonexisting recovery responses and database recovery gating after removing the browser marker.
