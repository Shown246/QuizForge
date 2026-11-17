# 0002: Docker-free logical exports and independent journal receipts

Status: Accepted engineering baseline, 2026-11-17. Product constraints unchanged.

References: OPS-03–07; TDD §§12–13; ARCHITECTURE §§12–14; ADR 0001.

Use the pinned `pg` client to export application rows and the explicitly selected
`auth.users` and `auth.identities` objects in one read-only repeatable-read
transaction. Capture the checksummed applied migration sources, catalog security
definitions, Auth column signatures, row counts and hashes with the snapshot.
Stream a versioned JSON-lines archive through gzip and pinned age 1.3.2. Only
ciphertext is written to disk. This application-specific logical format avoids
Docker and excludes session state, mail payloads, expired attempts and Auth
action tokens before encryption. It is not a general-purpose Supabase project dump.

Restore requires a clean compatible isolated Supabase target, archived migrations,
explicit target confirmation, maintenance mode and a verified independent journal.
Managed Auth schema/ownership is never replaced. Generated Auth columns are not
inserted. Exact Auth schemas must match. Application triggers are temporarily
disabled only inside the restore transaction and re-enabled before commit; FK,
content, historical result and security checks precede commit. New sessions and
fresh recovery are verified separately. The [controlled clean-target drill](../runbooks/RESTORE_DRILL_2026-11-17.md)
now passes original Auth linkage, newer account/quiz deletion replay and actual
desktop/mobile application checks, completing OPS-03. OPS-06 retains its global
journal coverage, delivered email and operating-prerequisite gates.

The production journal uses a restricted GitHub Actions credential against a
private repository. Encrypt UUID-only intent before dispatch. A dispatch starts
storage work but never authorizes purge. Later maintenance invocations download
the immutable artifact, verify its SHA-256 and authenticated contents, and check
its retention before issuing a receipt. Stable request IDs and workflow concurrency
deduplicate retries. Pending storage is retried through the existing fenced job.
Journal artifacts retain 14 days independently of seven-day backup artifacts.

Alternatives: Supabase CLI dumps currently require Docker; unrestricted pg_dump
includes managed internals and cannot filter expired rows directly. A database
journal cannot protect against restoring an older snapshot. Paid storage and
registration/history/retention reductions remain excluded.

Costs: one small ZIP dependency (`fflate`, pinned) for authenticated artifact
read-back; free Actions storage and runner usage must be measured before schedules
are enabled. Application workers hold a separately scoped journal credential.
Rotation preserves prior journal keys for the retention window; the backup runner
holds only the public recipient. Roll back the compatible app without reversing
additive SQL. Preserve this archive reader for existing version-1 archives.
